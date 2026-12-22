import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import * as v from 'valibot'
import { loadPluginsReference } from '#lib/data/references/plugins.ts'
import { loadServerApiReference, OPENAPI_FILE } from '#lib/data/references/server-api.ts'
import { documentationSourceCommit, loadRepositoryPages } from '#lib/data/repository-sources.ts'
import { RepositoryDocsModel, RepositoryPage } from '#lib/domain/repository.ts'
import type { ServerDocsArtifact } from '#lib/domain/server-docs.ts'
import { ProductVersion } from '#lib/domain/server-version.ts'
import { LocaleSchema } from '#lib/domain/site.ts'
import { DocsNavigationItem } from '#lib/features/navigation/navigation.ts'
import { parseWithContext } from '#lib/shared/valibot.ts'

const SERVER_PACKAGE_FILE = 'apps/server/package.json'

const PackageManifestSchema = v.object({
  version: v.string(),
})

const GuideIndexSchema = v.object({
  guides: v.array(
    v.looseObject({
      file: v.string(),
      locale: LocaleSchema,
      slug: v.pipe(v.string(), v.startsWith('server/')),
    }),
  ),
})

/**
 * The JSON of the Server docs artifact for the working tree: its references, guides and pages, with
 * the digests of the files they were read from. `guideIndexFile` is the guide index
 * `buildServerGuideIndex` wrote.
 *
 * With `release`, the artifact documents the Server's `package.json` version at
 * `SHUMOKU_DOCS_COMMIT`, and links to its tag; otherwise it is `next`. `channel` and `tag`, when
 * given, must match what the version makes.
 */
export async function buildServerArtifact(
  repositoryRoot: string,
  options: {
    release: boolean
    channel: string | undefined
    tag: string | undefined
    guideIndexFile: string
  },
) {
  const packagePath = path.join(repositoryRoot, SERVER_PACKAGE_FILE)
  const productVersion = Result.unwrap(
    ProductVersion.seal((await readJson(packagePath, PackageManifestSchema)).version),
  )

  const expectedChannel = productVersion.includes('-beta.') ? 'beta' : 'stable'
  const channel = options.release ? expectedChannel : 'development'
  const version = options.release ? productVersion : 'next'
  const tag = options.release ? `server-v${productVersion}` : null
  if (options.channel && options.channel !== channel) {
    throw new Error(`Server docs channel ${options.channel} does not match ${channel}`)
  }
  if (options.tag && options.tag !== tag) {
    throw new Error(`Server docs tag ${options.tag} does not match ${tag}`)
  }

  const configuredCommit = documentationSourceCommit()
  if (options.release && !configuredCommit) {
    throw new Error('Set SHUMOKU_DOCS_COMMIT to the commit a Server release documents')
  }
  // Without a configured commit, the working-tree artifact links to `main`.
  const commit = configuredCommit ?? 'main'
  const sourceRef = tag ?? commit
  const guideIndexPath = path.join(repositoryRoot, options.guideIndexFile)
  const serverApi = Result.unwrap(await loadServerApiReference(repositoryRoot))
  const plugins = Result.unwrap(await loadPluginsReference(repositoryRoot))
  const guideModel = await readJson(guideIndexPath, GuideIndexSchema)

  const inputDigests: Record<string, string> = {}
  const inputPaths = [
    packagePath,
    path.join(repositoryRoot, OPENAPI_FILE),
    ...plugins.plugins.map(({ source }) => path.join(repositoryRoot, source.file)),
    guideIndexPath,
  ]
  for (const filePath of inputPaths) {
    inputDigests[path.relative(repositoryRoot, filePath)] = sha256(await readFile(filePath))
  }

  const guides = []
  for (const guide of guideModel.guides) {
    const contents = await readFile(path.join(repositoryRoot, guide.file), 'utf8')
    inputDigests[guide.file] = sha256(contents)
    guides.push({ ...guide, body: guideBody(contents, guide.file) })
  }
  guides.sort((left, right) =>
    `${left.locale}/${left.slug}`.localeCompare(`${right.locale}/${right.slug}`),
  )

  const pages = Result.unwrap(await loadRepositoryPages(repositoryRoot))
    .filter(({ owner }) => owner === 'server')
    .sort((left, right) => left.route.localeCompare(right.route))
  for (const page of pages) {
    for (const { file } of RepositoryPage.allSources(page)) {
      inputDigests[file] = sha256(await readFile(path.join(repositoryRoot, file)))
    }
  }

  const content = withSourceRef(
    {
      schemaVersion: 2,
      product: 'server',
      release: { version, productVersion, channel, tag, sourceCommit: commit },
      references: {
        api: { ...serverApi, api: { ...serverApi.api, version: productVersion } },
        plugins,
      },
      guides,
      pages,
    },
    sourceRef,
  )
  const versionedContent = {
    ...content,
    navigation: navigation(content as unknown as ServerDocsArtifact, version, commit),
  }
  const integrity = {
    algorithm: 'sha256',
    inputs: Object.fromEntries(
      Object.entries(inputDigests).sort(([left], [right]) => left.localeCompare(right)),
    ),
    contentDigest: sha256(JSON.stringify(versionedContent)),
  }

  return { ...versionedContent, integrity }
}

/** The navigation of each language, with a group linking the guides and pages it leaves out. */
function navigation(snapshot: ServerDocsArtifact, version: string, commit: string) {
  return Object.fromEntries(
    (['en', 'ja'] as const).map((lang) => {
      const base = `/${lang}/server/${version}`
      const groups = Result.unwrap(
        DocsNavigationItem.forPath(
          base,
          lang,
          RepositoryDocsModel.seal({ sourceCommit: commit, pages: [] }),
          snapshot,
        ),
      )
      const linked = new Set<string>(
        groups.flatMap((item) => DocsNavigationItem.links(item).map(({ href }) => href)),
      )
      const extra = [
        ...snapshot.guides
          .filter((guide) => guide.locale === lang && guide.id !== 'server.overview')
          .map((guide) => ({
            label: guide.title,
            href: `${base}/guides/${guide.slug.replace(/^server\//, '')}`,
          })),
        ...snapshot.pages
          .filter((page) => page.publication === 'public' && !RepositoryPage.isOverview(page))
          .map((page) => ({
            label: page.title[lang] ?? page.title[page.canonicalLocale] ?? page.id,
            href: `${base}/${page.route}`,
          })),
      ].filter(({ href }) => !linked.has(href))
      const serialized = groups.map((item) => DocsNavigationItem.toArtifactItem(item))
      if (extra.length) {
        serialized.push({
          label: lang === 'ja' ? 'その他のドキュメント' : 'More documentation',
          links: extra,
        })
      }

      return [lang, serialized]
    }),
  )
}

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex')
}

async function readJson<T>(filePath: string, schema: v.GenericSchema<unknown, T>): Promise<T> {
  const value: unknown = JSON.parse(await readFile(filePath, 'utf8'))

  return Result.unwrap(parseWithContext(schema, value, filePath))
}

function withSourceRef<T>(value: T, sourceRef: string): T {
  return JSON.parse(JSON.stringify(value).replaceAll('/blob/main/', `/blob/${sourceRef}/`)) as T
}

function guideBody(contents: string, file: string): string {
  const body = contents.match(/^---\n[\s\S]*?\n---\n([\s\S]*)$/)?.[1]
  if (body === undefined) throw new Error(`${file}: invalid guide frontmatter`)

  return body
}
