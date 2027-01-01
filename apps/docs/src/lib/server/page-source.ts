import { type Dyn, type Self, Trait } from 'valof'
import type { PageContent } from '#lib/domain/page-content.ts'
import { type Lang, SiteUrl } from '#lib/domain/site.ts'
import { SearchDocument } from '#lib/features/search/search.ts'
import { DocsPath, PageTitle } from '#lib/server/docs-path.ts'
import type { LlmsScope } from '#lib/server/llms.ts'
import { SearchIndexing, SearchScope } from '#lib/server/search-indexing.ts'
import type { DocsServerMeta } from '#lib/server/server-meta.ts'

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
    content: (self: Self) => Promise<PageContent>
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
    }) => {
      const title = PageTitle.create(input.title)

      return {
        url: DocsPath.create(input.path),
        lang: input.lang,
        title,
        llmsScope: input.llmsScope,
        search: SearchIndexing.forPage(
          input.searchable ?? true,
          input.searchScope ?? SearchScope.defaultScope(),
          input.heading === undefined ? title : PageTitle.create(input.heading),
        ),
        server: input.server,
      }
    },
    markdown: async (page: Dyn<DocsPage>): Promise<string> => {
      const { markdown } = await page.content()
      const { url, lang, title, server } = page.value
      const canonicalUrl = SiteUrl.resolve(SiteUrl.docs(), url)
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
    },
    searchDocument: async (page: Dyn<DocsPage>, id: number): Promise<SearchDocument> => {
      const { sections } = await page.content()
      const { url, title, search } = page.value

      return SearchDocument.create(id, url, SearchIndexing.heading(search, title), sections)
    },
    compareByUrl: (left: Dyn<DocsPage>, right: Dyn<DocsPage>): number =>
      DocsPath.compare(left.value.url, right.value.url),
  }))
  .build()
