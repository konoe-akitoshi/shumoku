import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { type } from 'arktype'
import { readJsonFile, sha256 } from '#lib/data/files.ts'
import { loadPluginsReference } from '#lib/data/references/plugins.ts'
import { loadServerApiReference, OPENAPI_FILE } from '#lib/data/references/server-api.ts'
import { documentationSourceCommit, loadRepositoryPages } from '#lib/data/repository-sources.ts'
import { loadServerGuides, type ServerGuideSource } from '#lib/data/server-guides.ts'
import { RepositoryPage } from '#lib/domain/repository.ts'
import { ServerDocsRelease, ServerGuideArtifact } from '#lib/domain/server-docs.ts'
import { ProductVersion, type ServerVersion } from '#lib/domain/server-version.ts'
import { Lang } from '#lib/domain/site.ts'
import { DocsNavigationItem } from '#lib/features/navigation/navigation.ts'
import { parse } from '#lib/shared/schema.ts'

const SERVER_PACKAGE_FILE = 'apps/server/package.json'

const PackageManifestSchema = type({
  version: 'string',
})

/**
 * The JSON of the Server docs artifact for the working tree: its references, guides and pages, with
 * the digests of the files they were read from.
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
  },
) {
  const { version } = parse(
    PackageManifestSchema,
    await readJsonFile(path.join(repositoryRoot, SERVER_PACKAGE_FILE)),
    SERVER_PACKAGE_FILE,
  )
  const productVersion = ProductVersion.seal(version)
  const release = releaseOf(productVersion, options)

  const [serverApi, plugins, guides, repositoryPages] = await Promise.all([
    loadServerApiReference(repositoryRoot),
    loadPluginsReference(repositoryRoot),
    loadServerGuides(repositoryRoot),
    loadRepositoryPages(repositoryRoot),
  ])
  const pages = repositoryPages
    .filter(({ owner }) => owner === 'server')
    .sort((left, right) => left.route.localeCompare(right.route))

  const content = {
    ...withSourceRef(
      {
        schemaVersion: 2,
        product: 'server',
        release,
        references: {
          api: { ...serverApi, api: { ...serverApi.api, version: productVersion } },
          plugins,
        },
        guides,
        pages,
      },
      release.tag ?? release.sourceCommit,
    ),
    navigation: navigationOf(release.version, guides, pages),
  }

  return {
    ...content,
    integrity: {
      algorithm: 'sha256',
      inputs: await digestsOf(repositoryRoot, [
        SERVER_PACKAGE_FILE,
        OPENAPI_FILE,
        ...plugins.plugins.map(({ source }) => source.file),
        ...pages.flatMap((page) => RepositoryPage.allSources(page).map(({ file }) => file)),
        ...guides.map(({ file }) => file),
      ]),
      contentDigest: sha256(JSON.stringify(content)),
    },
  }
}

/**
 * The release the artifact documents. Without a configured commit, the working-tree artifact links
 * to `main`.
 */
function releaseOf(
  productVersion: ProductVersion,
  options: { release: boolean; channel: string | undefined; tag: string | undefined },
): ServerDocsRelease {
  const channel = options.release ? ProductVersion.channel(productVersion) : 'development'
  const tag = options.release ? ProductVersion.tag(productVersion) : null
  const configuredCommit = documentationSourceCommit()
  if (options.channel && options.channel !== channel) {
    throw new Error(`Server docs channel ${options.channel} does not match ${channel}`)
  }
  if (options.tag && options.tag !== tag) {
    throw new Error(`Server docs tag ${options.tag} does not match ${tag}`)
  }
  if (options.release && !configuredCommit) {
    throw new Error('Set SHUMOKU_DOCS_COMMIT to the commit a Server release documents')
  }

  return ServerDocsRelease.fromRaw({
    version: options.release ? productVersion : 'next',
    productVersion,
    channel,
    tag,
    sourceCommit: configuredCommit ?? 'main',
  })
}

/** The navigation of each language, with a group linking the guides and pages it leaves out. */
function navigationOf(
  version: ServerVersion,
  sources: readonly ServerGuideSource[],
  pages: RepositoryPage[],
) {
  const guides = sources.map((guide) =>
    ServerGuideArtifact.seal({
      id: guide.id,
      title: guide.title,
      description: guide.description,
      locale: guide.locale,
      canonicalLocale: guide.canonicalLocale,
      slug: guide.slug,
      status: guide.status,
      audience: guide.audience,
      owner: guide.owner,
      related: guide.related,
      file: guide.file,
      body: guide.body,
    }),
  )

  return Object.fromEntries(
    Lang.all().map((lang) => {
      const items = DocsNavigationItem.forServer(version, lang, { guides, pages })
      const base = `/${lang}/server/${version}`
      const linked = new Set<string>(
        items.flatMap((item) => DocsNavigationItem.links(item).map(({ href }) => href)),
      )
      const links = [
        ...guides
          .filter((guide) => guide.locale === lang && guide.id !== 'server.overview')
          .map((guide) => ({
            label: guide.title,
            href: `${base}/guides/${ServerGuideArtifact.routeSlug(guide)}`,
          })),
        ...pages
          .filter((page) => page.publication === 'public' && !RepositoryPage.isOverview(page))
          .map((page) => ({
            label: Lang.pick(lang, page.title) ?? page.title[page.canonicalLocale] ?? page.id,
            href: RepositoryPage.path(page, lang, version),
          })),
      ].filter(({ href }) => !linked.has(href))
      const more = {
        label: lang === 'ja' ? 'その他のドキュメント' : 'More documentation',
        links,
      }

      return [
        lang,
        [...items.map(DocsNavigationItem.toArtifactItem), ...(links.length > 0 ? [more] : [])],
      ]
    }),
  )
}

/** The digest of each of `files`, by path. */
async function digestsOf(
  repositoryRoot: string,
  files: readonly string[],
): Promise<Record<string, string>> {
  const entries = await Promise.all(
    files.map(
      async (file) => [file, sha256(await readFile(path.join(repositoryRoot, file)))] as const,
    ),
  )

  return Object.fromEntries(entries.sort(([left], [right]) => left.localeCompare(right)))
}

function withSourceRef<T>(value: T, sourceRef: string): T {
  return JSON.parse(JSON.stringify(value).replaceAll('/blob/main/', `/blob/${sourceRef}/`)) as T
}
