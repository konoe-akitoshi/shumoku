import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { flow } from '@shumoku/utils'
import { type Dyn, type Self, Trait } from 'valof'
import type { MissingRepositorySourceError } from '#lib/domain/repository.js'
import { type Lang, SiteUrl, siteUrl } from '#lib/domain/site.js'
import type { UnplacedRepositoryPageError } from '#lib/features/navigation/navigation.js'
import type { PageContent } from '#lib/features/reference/format.js'
import { SearchDocument } from '#lib/features/search/search.js'
import type { InvalidProductVersionError } from '#lib/features/versioning/server-version.js'
import {
  DocsPath,
  type EmptyPageTitleError,
  type InvalidDocsPathError,
  type PageTitle,
} from '#lib/server/docs-path.js'
import type { LlmsScope } from '#lib/server/llms.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'
import type {
  DocsServerMeta,
  MissingServerMetaError,
  ServerArtifactNotFoundError,
} from '#lib/server/server-meta.js'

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
  | MissingServerMetaError
  | ServerArtifactNotFoundError
  | DocsResourceNotFoundError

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

/** Contract implemented by each canonical route's colocated `source.ts`. */
export type PageSource = Trait<
  'PageSource',
  Record<never, never>,
  {
    pages: (self: Self) => Result.Result<readonly Dyn<DocsPage>[], DocsError>
  }
>
export const PageSource = Trait.companion<PageSource>().build()
