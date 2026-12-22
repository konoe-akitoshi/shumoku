import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow, pipe } from '@shumoku/utils'
import * as v from 'valibot'
import {
  type ModelLoadError,
  type ModelReadError,
  readBytes,
  readJsonFile,
  readText,
  sha256,
} from '#lib/data/files.ts'
import { splitFrontmatter } from '#lib/data/frontmatter.ts'
import { loadPluginsReference } from '#lib/data/references/plugins.ts'
import { loadServerApiReference, OPENAPI_FILE } from '#lib/data/references/server-api.ts'
import { documentationSourceCommit, loadRepositoryPages } from '#lib/data/repository-sources.ts'
import { RepositoryPage } from '#lib/domain/repository.ts'
import { ServerDocsRelease, ServerGuideArtifact } from '#lib/domain/server-docs.ts'
import { ProductVersion, type ServerVersion } from '#lib/domain/server-version.ts'
import { Lang, LocaleSchema } from '#lib/domain/site.ts'
import { DocsNavigationItem } from '#lib/features/navigation/navigation.ts'
import { parseWithContext, schemaFrom, type SchemaParseError } from '#lib/shared/valibot.ts'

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
  const productVersion = await flow(
    readJson(path.join(repositoryRoot, SERVER_PACKAGE_FILE), PackageManifestSchema),
    Result.andThen(({ version }) => ProductVersion.seal(version)),
  )
  if (Result.isFailure(productVersion)) return productVersion

  const release = releaseOf(productVersion.value, options)
  if (Result.isFailure(release)) return release

  const sources = await Result.sequence({
    serverApi: loadServerApiReference(repositoryRoot),
    plugins: loadPluginsReference(repositoryRoot),
    guides: readGuides(repositoryRoot, options.guideIndexFile),
    pages: loadRepositoryPages(repositoryRoot),
  })
  if (Result.isFailure(sources)) return sources

  const { serverApi, plugins, guides } = sources.value
  const pages = sources.value.pages
    .filter(({ owner }) => owner === 'server')
    .sort((left, right) => left.route.localeCompare(right.route))
  const navigation = navigationOf(release.value.version, guides, pages)
  if (Result.isFailure(navigation)) return navigation

  const inputs = await digestsOf(repositoryRoot, [
    SERVER_PACKAGE_FILE,
    OPENAPI_FILE,
    ...plugins.plugins.map(({ source }) => source.file),
    options.guideIndexFile,
    ...pages.flatMap((page) => RepositoryPage.allSources(page).map(({ file }) => file)),
    ...guides.map(({ file }) => file),
  ])
  if (Result.isFailure(inputs)) return inputs

  const content = {
    ...withSourceRef(
      {
        schemaVersion: 2,
        product: 'server',
        release: release.value,
        references: {
          api: { ...serverApi, api: { ...serverApi.api, version: productVersion.value } },
          plugins,
        },
        guides,
        pages,
      },
      release.value.tag ?? release.value.sourceCommit,
    ),
    navigation: navigation.value,
  }

  return Result.succeed({
    ...content,
    integrity: {
      algorithm: 'sha256',
      inputs: inputs.value,
      contentDigest: sha256(JSON.stringify(content)),
    },
  })
}

/**
 * The release the artifact documents. Without a configured commit, the working-tree artifact links
 * to `main`.
 */
function releaseOf(
  productVersion: ProductVersion,
  options: { release: boolean; channel: string | undefined; tag: string | undefined },
): Result.Result<ServerDocsRelease, ServerArtifactError | SchemaParseError> {
  const channel = options.release ? ProductVersion.channel(productVersion) : 'development'
  const tag = options.release ? ProductVersion.tag(productVersion) : null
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

  return ServerDocsRelease.seal({
    version: options.release ? productVersion : 'next',
    productVersion,
    channel,
    tag,
    sourceCommit: configuredCommit ?? 'main',
  })
}

/** The guides the index lists, with their Markdown, by language and slug. */
function readGuides(repositoryRoot: string, guideIndexFile: string) {
  return flow(
    readJson(path.join(repositoryRoot, guideIndexFile), GuideIndexSchema),
    Result.andThen(({ guides }) =>
      Result.sequence(guides, (guide) =>
        flow(
          readText(path.join(repositoryRoot, guide.file)),
          Result.andThen((contents) => {
            const split = splitFrontmatter(contents)

            return split
              ? Result.succeed({ ...guide, body: split.body })
              : Result.fail(
                  new ServerArtifactError({ details: `${guide.file}: invalid guide frontmatter` }),
                )
          }),
        ),
      ),
    ),
    Result.map((guides) =>
      guides.sort((left, right) =>
        `${left.locale}/${left.slug}`.localeCompare(`${right.locale}/${right.slug}`),
      ),
    ),
  )
}

/** The navigation of each language, with a group linking the guides and pages it leaves out. */
function navigationOf(
  version: ServerVersion,
  rawGuides: ReadonlyArray<{ file: string }>,
  pages: RepositoryPage[],
) {
  const guides = Result.sequence(rawGuides, (guide) =>
    parseWithContext(schemaFrom(ServerGuideArtifact.seal), guide, guide.file),
  )
  if (Result.isFailure(guides)) return guides

  return pipe(
    Result.sequence(Lang.all(), (lang) =>
      pipe(
        DocsNavigationItem.forServer(version, lang, { guides: guides.value, pages }),
        Result.map((items) => {
          const base = `/${lang}/server/${version}`
          const linked = new Set<string>(
            items.flatMap((item) => DocsNavigationItem.links(item).map(({ href }) => href)),
          )
          const links = [
            ...guides.value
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
          ] as const
        }),
      ),
    ),
    Result.map((entries) => Object.fromEntries(entries)),
  )
}

/** The digest of each of `files`, by path. */
function digestsOf(
  repositoryRoot: string,
  files: readonly string[],
): Result.ResultAsync<Record<string, string>, ModelReadError> {
  return flow(
    Result.sequence(files, (file) =>
      flow(
        readBytes(path.join(repositoryRoot, file)),
        Result.map((bytes) => [file, sha256(bytes)] as const),
      ),
    ),
    Result.map((entries) =>
      Object.fromEntries([...entries].sort(([left], [right]) => left.localeCompare(right))),
    ),
  )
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

function withSourceRef<T>(value: T, sourceRef: string): T {
  return JSON.parse(JSON.stringify(value).replaceAll('/blob/main/', `/blob/${sourceRef}/`)) as T
}
