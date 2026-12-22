import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow, pipe } from '@shumoku/utils'
import * as v from 'valibot'
import { type ModelLoadError, ModelReadError, readJsonFile } from '#lib/data/loaders.ts'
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

export class ServerArtifactError extends ErrorFactory({
  name: 'ServerArtifactError',
  message: ({ details }) => details,
  fields: ErrorFactory.fields<{ details: string }>(),
}) {}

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
  const productVersion = await flow(
    readJson(packagePath, PackageManifestSchema),
    Result.andThen(({ version }) => ProductVersion.seal(version)),
  )
  if (Result.isFailure(productVersion)) return productVersion

  const release = releaseOf(productVersion.value, options)
  if (Result.isFailure(release)) return release

  const { version, channel, tag, commit } = release.value
  const guideIndexPath = path.join(repositoryRoot, options.guideIndexFile)
  const sources = await Result.sequence({
    serverApi: loadServerApiReference(repositoryRoot),
    plugins: loadPluginsReference(repositoryRoot),
    guideIndex: readJson(guideIndexPath, GuideIndexSchema),
    pages: loadRepositoryPages(repositoryRoot),
  })
  if (Result.isFailure(sources)) return sources

  const { serverApi, plugins, guideIndex } = sources.value
  const guides = await Result.sequence(guideIndex.guides, (guide) =>
    flow(
      readText(path.join(repositoryRoot, guide.file)),
      Result.andThen((contents) =>
        pipe(
          guideBody(contents, guide.file),
          Result.map((body) => ({ guide: { ...guide, body }, contents })),
        ),
      ),
    ),
  )
  if (Result.isFailure(guides)) return guides

  const pages = sources.value.pages
    .filter(({ owner }) => owner === 'server')
    .sort((left, right) => left.route.localeCompare(right.route))
  const fileDigests = await Result.sequence(
    [
      packagePath,
      path.join(repositoryRoot, OPENAPI_FILE),
      ...plugins.plugins.map(({ source }) => path.join(repositoryRoot, source.file)),
      guideIndexPath,
      ...pages.flatMap((page) =>
        RepositoryPage.allSources(page).map(({ file }) => path.join(repositoryRoot, file)),
      ),
    ],
    (filePath) =>
      flow(
        readBytes(filePath),
        Result.map((bytes) => [path.relative(repositoryRoot, filePath), sha256(bytes)] as const),
      ),
  )
  if (Result.isFailure(fileDigests)) return fileDigests

  const inputDigests = [
    ...fileDigests.value,
    ...guides.value.map(({ guide, contents }) => [guide.file, sha256(contents)] as const),
  ]
  const content = withSourceRef(
    {
      schemaVersion: 2,
      product: 'server',
      release: {
        version,
        productVersion: productVersion.value,
        channel,
        tag,
        sourceCommit: commit,
      },
      references: {
        api: { ...serverApi, api: { ...serverApi.api, version: productVersion.value } },
        plugins,
      },
      guides: guides.value
        .map(({ guide }) => guide)
        .sort((left, right) =>
          `${left.locale}/${left.slug}`.localeCompare(`${right.locale}/${right.slug}`),
        ),
      pages,
    },
    tag ?? commit,
  )
  const navigation = navigationOf(content as unknown as ServerDocsArtifact, version, commit)
  if (Result.isFailure(navigation)) return navigation

  const versionedContent = { ...content, navigation: navigation.value }
  const integrity = {
    algorithm: 'sha256',
    inputs: Object.fromEntries(
      [...inputDigests].sort(([left], [right]) => left.localeCompare(right)),
    ),
    contentDigest: sha256(JSON.stringify(versionedContent)),
  }

  return Result.succeed({ ...versionedContent, integrity })
}

/**
 * The version, channel, tag and commit of the artifact. Without a configured commit, the
 * working-tree artifact links to `main`.
 */
function releaseOf(
  productVersion: ProductVersion,
  options: { release: boolean; channel: string | undefined; tag: string | undefined },
): Result.Result<
  { version: string; channel: string; tag: string | null; commit: string },
  ServerArtifactError
> {
  const channel = options.release
    ? productVersion.includes('-beta.')
      ? 'beta'
      : 'stable'
    : 'development'
  const tag = options.release ? `server-v${productVersion}` : null
  const configuredCommit = documentationSourceCommit()
  if (options.channel && options.channel !== channel) {
    return Result.fail(
      new ServerArtifactError({
        details: `Server docs channel ${options.channel} does not match ${channel}`,
      }),
    )
  }
  if (options.tag && options.tag !== tag) {
    return Result.fail(
      new ServerArtifactError({ details: `Server docs tag ${options.tag} does not match ${tag}` }),
    )
  }
  if (options.release && !configuredCommit) {
    return Result.fail(
      new ServerArtifactError({
        details: 'Set SHUMOKU_DOCS_COMMIT to the commit a Server release documents',
      }),
    )
  }

  return Result.succeed({
    version: options.release ? productVersion : 'next',
    channel,
    tag,
    commit: configuredCommit ?? 'main',
  })
}

/** The navigation of each language, with a group linking the guides and pages it leaves out. */
function navigationOf(snapshot: ServerDocsArtifact, version: string, commit: string) {
  return pipe(
    Result.sequence(['en', 'ja'] as const, (lang) => {
      const base = `/${lang}/server/${version}`

      return pipe(
        DocsNavigationItem.forPath(
          base,
          lang,
          RepositoryDocsModel.seal({ sourceCommit: commit, pages: [] }),
          snapshot,
        ),
        Result.map((groups) => {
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
          const more = {
            label: lang === 'ja' ? 'その他のドキュメント' : 'More documentation',
            links: extra,
          }

          return [lang, extra.length ? [...serialized, more] : serialized] as const
        }),
      )
    }),
    Result.map((entries) => Object.fromEntries(entries)),
  )
}

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex')
}

function readJson<T>(
  filePath: string,
  schema: v.GenericSchema<unknown, T>,
): Result.ResultAsync<T, ModelLoadError> {
  return flow(
    readJsonFile(filePath),
    Result.andThen((value) => parseWithContext(schema, value, filePath)),
  )
}

function readText(filePath: string): Result.ResultAsync<string, ModelReadError> {
  return Result.try({
    try: () => readFile(filePath, 'utf8'),
    catch: (cause) => new ModelReadError({ filePath, cause }),
  })
}

function readBytes(filePath: string): Result.ResultAsync<Uint8Array, ModelReadError> {
  return Result.try({
    try: () => readFile(filePath),
    catch: (cause) => new ModelReadError({ filePath, cause }),
  })
}

function withSourceRef<T>(value: T, sourceRef: string): T {
  return JSON.parse(JSON.stringify(value).replaceAll('/blob/main/', `/blob/${sourceRef}/`)) as T
}

function guideBody(contents: string, file: string): Result.Result<string, ServerArtifactError> {
  const body = contents.match(/^---\n[\s\S]*?\n---\n([\s\S]*)$/)?.[1]
  if (body === undefined) {
    return Result.fail(new ServerArtifactError({ details: `${file}: invalid guide frontmatter` }))
  }

  return Result.succeed(body)
}
