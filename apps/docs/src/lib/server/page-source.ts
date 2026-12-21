import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow, pipe } from '@shumoku/utils'
import { type Dyn, Enum, type Self, Trait, Val } from 'valof'
import type { ModelLoadError } from '#lib/data/loaders.js'
import type { RepositorySourceError } from '#lib/data/repository-sources.js'
import type {
  RepositoryPage,
  ServerDocsArtifact,
  ServerDocsChannel,
  ServerVersionsModel,
} from '#lib/domain/model.js'
import { type Lang, siteUrl } from '#lib/domain/site.js'
import {
  localizedPage,
  type MissingRepositorySourceError,
  prepareRepositoryMarkdown,
} from '#lib/features/article/article.js'
import type { UnplacedRepositoryPageError } from '#lib/features/navigation/navigation.js'
import {
  fallbackNoteText,
  joinBlocks,
  joinText,
  PageContent,
  versionNoticeText,
} from '#lib/features/reference/format.js'
import { SearchDocument } from '#lib/features/search/search.js'
import {
  type InvalidProductVersionError,
  ProductVersion,
  selectedServerArtifact,
  ServerVersion,
} from '#lib/features/versioning/server-version.js'
import type { ReferenceBuildError } from '#lib/server/model.js'
import { absolutizeMarkdownLinks, type MarkdownRenderer } from '#lib/shared/markdown/markdown.js'

export class InvalidDocsPathError extends ErrorFactory({
  name: 'InvalidDocsPathError',
  message: ({ value }) => `DocsPath must start with '/': ${value}`,
  fields: ErrorFactory.fields<{ value: string }>(),
}) {}

export class EmptyPageTitleError extends ErrorFactory({
  name: 'EmptyPageTitleError',
  message: 'PageTitle must not be empty',
}) {}

export class MissingServerMetaError extends ErrorFactory({
  name: 'MissingServerMetaError',
  message: 'Server page is missing server metadata',
}) {}

export class ServerArtifactNotFoundError extends ErrorFactory({
  name: 'ServerArtifactNotFoundError',
  message: ({ version }) => `Server artifact not found: ${version}`,
  fields: ErrorFactory.fields<{ version: string }>(),
}) {}

export class DocsResourceNotFoundError extends ErrorFactory({
  name: 'DocsResourceNotFoundError',
  message: ({ kind, id }) => `${kind} not found: ${id}`,
  fields: ErrorFactory.fields<{ kind: string; id: string }>(),
}) {}

export type DocsError =
  | ModelLoadError
  | ReferenceBuildError
  | RepositorySourceError
  | MissingRepositorySourceError
  | UnplacedRepositoryPageError
  | InvalidDocsPathError
  | EmptyPageTitleError
  | InvalidProductVersionError
  | MissingServerMetaError
  | ServerArtifactNotFoundError
  | DocsResourceNotFoundError

export type DocsPath = Val<'DocsPath', string>
export const DocsPath = Val.companion<DocsPath>()
  .implSeal((value, seal): Result.Result<DocsPath, InvalidDocsPathError> => {
    const normalized = value.replace(/\.html$/, '').replace(/\/$/, '') || '/'
    if (!normalized.startsWith('/')) {
      return Result.fail(new InvalidDocsPathError({ value }))
    }

    return Result.succeed(seal(normalized))
  })
  .impl(() => ({
    absoluteUrl: (path) => new URL(path, siteUrl).href,
    markdownUrl: (path) => new URL(`${path}.md`, siteUrl).href,
    markdownParam: (path) => path.slice(1),
    topSection: (path) => path.split('/')[2],
  }))
  .implAssoc(({ seal }) => ({
    fromMarkdownParam: (param: string) => seal(`/${param}`),
    compare: (left: DocsPath, right: DocsPath) => (left < right ? -1 : left > right ? 1 : 0),
  }))
  .build()

export type PageTitle = Val<'PageTitle', string>
export const PageTitle = Val.companion<PageTitle>()
  .implSeal((value, seal): Result.Result<PageTitle, EmptyPageTitleError> => {
    const trimmed = value.trim()
    if (trimmed.length === 0) {
      return Result.fail(new EmptyPageTitleError())
    }

    return Result.succeed(seal(trimmed))
  })
  .impl(() => ({
    llmsLabel: (title) => title.replace(/[[\]\n]/g, ''),
  }))
  .build()

export type RepositoryPageId = Val<'RepositoryPageId', string>
export const RepositoryPageId = Val.companion<RepositoryPageId>().build()

export type DocsServerMeta = Val<
  'DocsServerMeta',
  {
    version: ServerVersion
    productVersion: ProductVersion
    channel: ServerDocsChannel
  }
>
export const DocsServerMeta = Val.companion<DocsServerMeta>()
  .implAssoc(({ seal }) => ({
    fromArtifact: (
      artifact: ServerDocsArtifact,
    ): Result.Result<DocsServerMeta, InvalidProductVersionError> =>
      pipe(
        ProductVersion.seal(artifact.release.productVersion),
        Result.map((productVersion) =>
          seal({
            version: ServerVersion.seal(artifact.release.version),
            productVersion,
            channel: artifact.release.channel,
          }),
        ),
      ),
    requireArtifact: (
      server: DocsServerMeta | undefined,
      versions: ServerVersionsModel,
    ): Result.Result<ServerDocsArtifact, MissingServerMetaError | ServerArtifactNotFoundError> => {
      if (!server) return Result.fail(new MissingServerMetaError())
      const artifact = versions.versions.find(({ release }) => release.version === server.version)
      if (!artifact)
        return Result.fail(new ServerArtifactNotFoundError({ version: server.version }))

      return Result.succeed(artifact)
    },
  }))
  .build()

export type SearchScope = Val<'SearchScope', 'default' | 'archive' | 'prerelease'>
export const SearchScope = Val.companion<SearchScope>()
  .implAssoc(({ seal }) => ({
    defaultScope: () => seal('default'),
    fromServerArtifact: (artifact: ServerDocsArtifact, versions: ServerVersionsModel) => {
      const { latest, beta } = versions.aliases
      if (artifact.release.version === latest || (!latest && artifact.release.version === beta)) {
        return seal('default')
      }
      return seal(artifact.release.channel === 'stable' ? 'archive' : 'prerelease')
    },
  }))
  .build()

export type SearchIndexing = Enum<
  'SearchIndexing',
  {
    Excluded: Record<never, never>
    Indexed: { scope: SearchScope; heading: PageTitle }
  }
>
export const SearchIndexing = Enum.companion<SearchIndexing>()
  .impl(() => ({
    isIndexed: (indexing): boolean =>
      SearchIndexing.match(indexing, {
        Excluded: () => false,
        Indexed: () => true,
      }),
    isDefault: (indexing): boolean =>
      SearchIndexing.match(indexing, {
        Excluded: () => false,
        Indexed: ({ scope }) => scope === 'default',
      }),
    heading: (indexing, fallback: PageTitle): PageTitle =>
      SearchIndexing.match(indexing, {
        Excluded: () => fallback,
        Indexed: ({ heading }) => heading,
      }),
  }))
  .implAssoc(() => ({
    defaultIndexed: (heading: PageTitle): SearchIndexing =>
      SearchIndexing.Indexed.create({ scope: SearchScope.defaultScope(), heading }),
    forPage: (searchable: boolean, scope: SearchScope, heading: PageTitle): SearchIndexing =>
      searchable
        ? SearchIndexing.Indexed.create({ scope, heading })
        : SearchIndexing.Excluded.create({}),
  }))
  .build()

export type LlmsScopeSlug = Val<'LlmsScopeSlug', string>
export const LlmsScopeSlug = Val.companion<LlmsScopeSlug>().build()

export type FullLlmsScope = Val<'FullLlmsScope', string>
export const FullLlmsScope = Val.companion<FullLlmsScope>().build()

export type LlmsScope = Enum<
  'LlmsScope',
  {
    Overview: Record<never, never>
    Cli: Record<never, never>
    Library: Record<never, never>
    Server: { server: DocsServerMeta }
  }
>
export const LlmsScope = Enum.companion<LlmsScope>()
  .impl(() => ({
    slug: (scope): LlmsScopeSlug =>
      LlmsScope.match(scope, {
        Overview: () => LlmsScopeSlug.seal('overview'),
        Cli: () => LlmsScopeSlug.seal('cli'),
        Library: () => LlmsScopeSlug.seal('library'),
        Server: ({ server }) => LlmsScopeSlug.seal(`server/${server.version}`),
      }),
    fullScope: (scope, lang: Lang): FullLlmsScope =>
      FullLlmsScope.seal(`${lang}/${LlmsScope.slug(scope)}`),
    channel: (scope): ServerDocsChannel | undefined =>
      LlmsScope.match(scope, {
        Server: ({ server }) => server.channel,
        _: () => undefined,
      }),
  }))
  .build()

export type ServerVersionScope = Val<
  'ServerVersionScope',
  {
    server: DocsServerMeta
    searchScope: SearchScope
    llmsScope: LlmsScope
  }
>
export const ServerVersionScope = Val.companion<ServerVersionScope>()
  .implAssoc(({ seal }) => ({
    fromArtifact: (
      artifact: ServerDocsArtifact,
      versions: ServerVersionsModel,
    ): Result.Result<ServerVersionScope, InvalidProductVersionError> =>
      pipe(
        DocsServerMeta.fromArtifact(artifact),
        Result.map((server) =>
          seal({
            server,
            searchScope: SearchScope.fromServerArtifact(artifact, versions),
            llmsScope: LlmsScope.Server.create({ server }),
          }),
        ),
      ),
  }))
  .build()

/** One canonical documentation page contributed by a route's colocated `source.ts`. */
export type DocsPage = Trait<
  'DocsPage',
  {
    url: DocsPath
    lang: Lang
    title: PageTitle
    llmsScope: LlmsScope
    search: SearchIndexing
    server: DocsServerMeta | undefined
  },
  {
    content: (self: Self) => Result.ResultAsync<PageContent, DocsError>
  }
>
export const DocsPage = Trait.companion<DocsPage>()
  .implAssoc(() => ({
    markdown: (page: Dyn<DocsPage>): Result.ResultAsync<string, DocsError> =>
      flow(
        page.content(),
        Result.map(({ markdown }) => {
          const { url, lang, title, server } = page.value
          const canonicalUrl = DocsPath.absoluteUrl(url)
          const meta = [
            `Canonical: ${canonicalUrl}`,
            `Language: ${lang}`,
            ...(server
              ? [
                  `Server documentation version: ${server.version}`,
                  `Product version: ${server.productVersion}`,
                  `Channel: ${server.channel}`,
                ]
              : []),
          ].join('\n')

          return `# ${title}\n\n${meta}\n\n${markdown}\n`
        }),
      ),
    searchDocument: (
      page: Dyn<DocsPage>,
      id: number,
    ): Result.ResultAsync<SearchDocument, DocsError> =>
      flow(
        page.content(),
        Result.map(({ sections }) => {
          const { url, title, search } = page.value

          return SearchDocument.create(id, url, SearchIndexing.heading(search, title), sections)
        }),
      ),
    compareByUrl: (left: Dyn<DocsPage>, right: Dyn<DocsPage>): number =>
      DocsPath.compare(left.value.url, right.value.url),
  }))
  .build()

/** Contract implemented by each canonical route's colocated `source.ts`. */
export type PageSource = Trait<
  'PageSource',
  Record<never, never>,
  {
    pages: (self: Self) => Result.ResultAsync<readonly Dyn<DocsPage>[], DocsError>
  }
>
export const PageSource = Trait.companion<PageSource>().build()

export type LlmsPageEntry = Val<'LlmsPageEntry', { url: DocsPath; title: PageTitle }>
export const LlmsPageEntry = Val.companion<LlmsPageEntry>().build()

export type LlmsScopeGroup = Val<
  'LlmsScopeGroup',
  {
    lang: Lang
    scope: LlmsScope
    slug: LlmsScopeSlug
    fullScope: FullLlmsScope
    pages: LlmsPageEntry[]
  }
>
export const LlmsScopeGroup = Val.companion<LlmsScopeGroup>()
  .implAssoc(({ seal }) => ({
    groupPages: (pages: readonly Dyn<DocsPage>[]): readonly LlmsScopeGroup[] => {
      const grouped = new Map<
        FullLlmsScope,
        {
          lang: Lang
          scope: LlmsScope
          slug: LlmsScopeSlug
          fullScope: FullLlmsScope
          pages: LlmsPageEntry[]
        }
      >()
      for (const page of pages) {
        const { lang, llmsScope: scope, url, title } = page.value
        const slug = LlmsScope.slug(scope)
        const fullScope = LlmsScope.fullScope(scope, lang)
        const entry = LlmsPageEntry.seal({ url, title })
        const existing = grouped.get(fullScope)
        if (existing) {
          existing.pages.push(entry)
        } else {
          grouped.set(fullScope, { lang, scope, slug, fullScope, pages: [entry] })
        }
      }
      return [...grouped.values()]
        .map((group) => seal(group))
        .sort((left, right) => left.fullScope.localeCompare(right.fullScope))
    },
  }))
  .build()

export function selectedServerUrl(
  versions: ServerVersionsModel,
  lang: Lang,
): Result.Result<DocsPath, InvalidDocsPathError> {
  const selected = selectedServerArtifact(versions)

  return DocsPath.seal(
    selected
      ? resolve('/[lang=lang]/server/[version=html]', { lang, version: selected.release.version })
      : resolve('/[lang=lang]', { lang }),
  )
}

/** Shared Markdown + search section builder for repository Markdown documents. */
export async function repositoryPageContent(options: {
  page: RepositoryPage
  pages: readonly RepositoryPage[]
  lang: Lang
  url: DocsPath
  sourceRef: string
  renderer: MarkdownRenderer
  fallbackNote?: 'document' | 'english'
  serverVersion?: ServerVersion
  channel?: ServerDocsChannel
}): Result.ResultAsync<PageContent, MissingRepositorySourceError> {
  const {
    page,
    pages,
    lang,
    url,
    sourceRef,
    renderer,
    fallbackNote = 'document',
    serverVersion,
    channel,
  } = options
  const localizedResult = localizedPage(page, lang)
  if (Result.isFailure(localizedResult)) return localizedResult
  const localized = localizedResult.value

  const preparedResult = prepareRepositoryMarkdown(page, pages, lang, sourceRef, {
    stripTitle: true,
    ...(serverVersion ? { serverVersion } : {}),
  })
  if (Result.isFailure(preparedResult)) return preparedResult
  const prepared = preparedResult.value

  const notice = channel ? versionNoticeText(lang, channel) : undefined
  const fallback = localized.fallback ? fallbackNoteText(lang, fallbackNote) : undefined

  return Result.succeed(
    PageContent.create(
      joinBlocks([
        notice,
        localized.source.file,
        localized.description,
        fallback,
        absolutizeMarkdownLinks(prepared, siteUrl),
      ]),
      await renderer.searchSections(prepared, url, localized.title, {
        intro: joinText([notice, localized.source.file, localized.description, fallback]),
      }),
    ),
  )
}
