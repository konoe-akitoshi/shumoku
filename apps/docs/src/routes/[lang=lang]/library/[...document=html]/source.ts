import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { RepositoryPage } from '#lib/domain/repository.js'
import { repositoryDocs } from '#lib/server/content.js'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { langs, repositoryPageContent, RepositoryPageId } from '#lib/server/docs.js'
import { LlmsScope } from '#lib/server/llms.js'
import { markdownRenderer } from '#lib/server/markdown-renderer.js'
import { DocsPage, DocsResourceNotFoundError, PageSource } from '#lib/server/page-source.js'
import { SearchIndexing, SearchScope } from '#lib/server/search-indexing.js'

const libraryPages = () =>
  repositoryDocs.pages.filter(
    ({ owner, route, publication }) =>
      owner === 'library' && route !== 'overview' && publication !== 'private',
  )

export const entries = () =>
  libraryPages().flatMap((page) => langs.map((lang) => ({ lang, document: page.route })))

export function findDocument(document: string) {
  return libraryPages().find(({ route }) => route === document)
}

type LibraryDocumentPage = Val<'LibraryDocumentPage', { pageId: RepositoryPageId }, DocsPage>
const LibraryDocumentPage = Val.companion<LibraryDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: async (self) => {
      const page = repositoryDocs.pages.find(({ id }) => id === self.pageId)
      if (!page) {
        return Result.fail(
          new DocsResourceNotFoundError({
            kind: 'Library repository document',
            id: self.pageId,
          }),
        )
      }

      return repositoryPageContent({
        page,
        pages: repositoryDocs.pages,
        lang: self.lang,
        url: self.url,
        sourceRef: repositoryDocs.sourceCommit,
        renderer: markdownRenderer,
        fallbackNote: 'english',
      })
    },
  }))
  .build()

type LibraryDocumentPageSource = Val<'LibraryDocumentPageSource', Record<never, never>, PageSource>
export const LibraryDocumentPageSource = Val.companion<LibraryDocumentPageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(
        libraryPages().flatMap((page) =>
          langs.map((lang) =>
            pipe(
              RepositoryPage.localized(page, lang),
              Result.andThen((localized) => {
                return pipe(
                  Result.sequence({
                    title: PageTitle.seal(localized.title),
                    url: DocsPath.seal(
                      resolve('/[lang=lang]/library/[...document=html]', {
                        lang,
                        document: page.route,
                      }),
                    ),
                  }),
                  Result.map(({ title, url }) =>
                    LibraryDocumentPage.dyn<DocsPage>(
                      LibraryDocumentPage.seal({
                        url,
                        lang,
                        title,
                        llmsScope: LlmsScope.Library.create({}),
                        search: SearchIndexing.forPage(
                          page.searchable,
                          SearchScope.defaultScope(),
                          title,
                        ),
                        server: undefined,
                        pageId: RepositoryPageId.seal(page.id),
                      }),
                    ),
                  ),
                )
              }),
            ),
          ),
        ),
      ),
  }))
  .build()
