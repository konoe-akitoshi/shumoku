import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow, pipe } from '@shumoku/utils'
import { type Dyn, type Self, Trait } from 'valof'
import type { MissingRepositorySourceError } from '#lib/domain/repository.ts'
import type { InvalidProductVersionError } from '#lib/domain/server-version.ts'
import { type Lang, SiteUrl, siteUrl } from '#lib/domain/site.ts'
import type { UnplacedRepositoryPageError } from '#lib/features/navigation/navigation.ts'
import type { PageContent } from '#lib/features/reference/format.ts'
import { SearchDocument } from '#lib/features/search/search.ts'
import {
  DocsPath,
  type EmptyPageTitleError,
  type InvalidDocsPathError,
  PageTitle,
} from '#lib/server/docs-path.ts'
import type { LlmsScope } from '#lib/server/llms.ts'
import { SearchIndexing, SearchScope } from '#lib/server/search-indexing.ts'
import type { DocsServerMeta } from '#lib/server/server-meta.ts'

export class DocsResourceNotFoundError extends ErrorFactory({
  name: 'DocsResourceNotFoundError',
  message: ({ kind, id }) => `${kind} not found: ${id}`,
  fields: ErrorFactory.fields<{ kind: string; id: string }>(),
}) {}

export type DocsError =
  | MissingRepositorySourceError
  | UnplacedRepositoryPageError
  | InvalidDocsPathError
  | EmptyPageTitleError
  | InvalidProductVersionError
  | DocsResourceNotFoundError

/** One canonical documentation page listed by a route's colocated `source.ts`. */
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
    /**
     * Seals a page's path and titles into the fields every page has. Search indexes the page under
     * `heading` (default `title`) in `searchScope` (default the default scope), unless
     * `searchable` is false.
     */
    fields: (input: {
      lang: Lang
      path: string
      title: string
      llmsScope: LlmsScope
      server?: DocsServerMeta
      searchScope?: SearchScope
      searchable?: boolean
      heading?: string
    }) =>
      pipe(
        Result.sequence({
          url: DocsPath.seal(input.path),
          title: PageTitle.seal(input.title),
          heading: PageTitle.seal(input.heading ?? input.title),
        }),
        Result.map(({ url, title, heading }) => ({
          url,
          lang: input.lang,
          title,
          llmsScope: input.llmsScope,
          search: SearchIndexing.forPage(
            input.searchable ?? true,
            input.searchScope ?? SearchScope.defaultScope(),
            heading,
          ),
          server: input.server,
        })),
      ),
    markdown: (page: Dyn<DocsPage>): Result.ResultAsync<string, DocsError> =>
      flow(
        page.content(),
        Result.map(({ markdown }) => {
          const { url, lang, title, server } = page.value
          const canonicalUrl = SiteUrl.resolve(siteUrl, url)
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
