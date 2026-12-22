import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { error } from '@sveltejs/kit'
import { type Dyn, Val } from 'valof'
import { RepositoryPage } from '#lib/domain/repository.ts'
import type { Lang } from '#lib/domain/site.ts'
import { repositoryDocs } from '#lib/server/content.ts'
import { langs, RepositoryDocument, repositoryPageContent } from '#lib/server/docs.ts'
import { DocsLayoutData } from '#lib/server/layout.ts'
import type { LlmsScope } from '#lib/server/llms.ts'
import { markdownRenderer } from '#lib/server/markdown-renderer.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'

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
        pages: repositoryDocs.pages,
        lang: self.lang,
        url: self.url,
        sourceRef: repositoryDocs.sourceCommit,
        renderer: markdownRenderer,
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
        langs.map((lang) => ({ lang, document: RepositoryPage.routeParam(page) })),
      ),
    pages: (route): Result.Result<readonly Dyn<DocsPage>[], DocsError> =>
      Result.sequence(
        publishedPages(route).flatMap((page) =>
          langs.map((lang) =>
            pipe(
              RepositoryPage.localized(page, lang),
              Result.andThen((localized) =>
                DocsPage.fields({
                  lang,
                  path: RepositoryPage.path(page, lang, undefined),
                  title: localized.title,
                  llmsScope: route.llmsScope,
                  searchable: page.searchable,
                }),
              ),
              Result.map((fields) =>
                RepositoryDocumentPage.dyn<DocsPage>(
                  RepositoryDocumentPage.seal({
                    ...fields,
                    page,
                    fallbackNote: route.fallbackNote,
                  }),
                ),
              ),
            ),
          ),
        ),
      ),
    /** The `load` of the route's `+page.server.ts`. */
    load: async (route, lang: Lang, document: string) => {
      const page = publishedPages(route).find(
        (candidate) => RepositoryPage.routeParam(candidate) === document,
      )
      if (!page) error(404)

      const doc = Result.unwrap(
        await RepositoryDocument.render(page, {
          pages: repositoryDocs.pages,
          lang,
          sourceRef: repositoryDocs.sourceCommit,
        }),
      )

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
