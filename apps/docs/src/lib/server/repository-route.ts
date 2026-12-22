import { error } from '@sveltejs/kit'
import { type Dyn, Val } from 'valof'
import { RepositoryPage } from '#lib/domain/repository.ts'
import { Lang } from '#lib/domain/site.ts'
import { repositoryDocs } from '#lib/server/content.ts'
import { RepositoryDocument, repositoryPageContent } from '#lib/server/docs.ts'
import { DocsLayoutData } from '#lib/server/layout.ts'
import type { LlmsScope } from '#lib/server/llms.ts'
import { DocsPage } from '#lib/server/page-source.ts'

type RepositoryDocumentPage = Val<
  'RepositoryDocumentPage',
  { page: RepositoryPage; fallbackNote: 'document' | 'english' },
  DocsPage
>
const RepositoryDocumentPage = Val.companion<RepositoryDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: (self) =>
      repositoryPageContent({
        page: self.page,
        lang: self.lang,
        url: self.url,
        fallbackNote: self.fallbackNote,
      }),
  }))
  .build()

/** A `[...document=html]` route that serves one owner's repository Markdown pages. */
export type RepositoryRoute = Val<
  'RepositoryRoute',
  {
    owner: RepositoryPage['owner']
    servesOverview: boolean
    llmsScope: LlmsScope
    fallbackNote: 'document' | 'english'
  }
>
export const RepositoryRoute = Val.companion<RepositoryRoute>()
  .impl(() => ({
    entries: (route) =>
      publishedPages(route).flatMap((page) =>
        Lang.all().map((lang) => ({ lang, document: RepositoryPage.routeParam(page) })),
      ),
    pages: (route): Dyn<DocsPage>[] =>
      publishedPages(route).flatMap((page) =>
        Lang.all().map((lang) =>
          RepositoryDocumentPage.dyn<DocsPage>(
            RepositoryDocumentPage.seal({
              ...DocsPage.fields({
                lang,
                path: RepositoryPage.path(page, lang, undefined),
                title: RepositoryPage.localized(page, lang).title,
                llmsScope: route.llmsScope,
                searchable: page.searchable,
              }),
              page,
              fallbackNote: route.fallbackNote,
            }),
          ),
        ),
      ),
    /** The `load` of the route's `+page.server.ts`. */
    load: async (route, lang: Lang, document: string) => {
      const page = publishedPages(route).find(
        (candidate) => RepositoryPage.routeParam(candidate) === document,
      )
      if (!page) error(404)

      const doc = await RepositoryDocument.render(page, lang, undefined)

      return {
        layout: DocsLayoutData.forPage({
          lang,
          title: doc.title,
          description: doc.description,
          pathname: RepositoryPage.path(page, lang, undefined),
        }),
        document: doc,
      }
    },
  }))
  .build()

function publishedPages(route: RepositoryRoute): RepositoryPage[] {
  return repositoryDocs.pages.filter(
    (page) =>
      page.owner === route.owner &&
      !RepositoryPage.isPrivate(page) &&
      (route.servesOverview || !RepositoryPage.isOverview(page)),
  )
}
