import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { RepositoryPage } from '#lib/domain/repository.ts'
import { repositoryDocs } from '#lib/server/content.ts'
import { langs, repositoryPageContent } from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { markdownRenderer } from '#lib/server/markdown-renderer.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'

const libraryPages = () =>
  repositoryDocs.pages.filter(
    (page) =>
      page.owner === 'library' &&
      !RepositoryPage.isOverview(page) &&
      !RepositoryPage.isPrivate(page),
  )

export const entries = () =>
  libraryPages().flatMap((page) => langs.map((lang) => ({ lang, document: page.route })))

export function findDocument(document: string) {
  return libraryPages().find(({ route }) => route === document)
}

type LibraryDocumentPage = Val<'LibraryDocumentPage', { page: RepositoryPage }, DocsPage>
const LibraryDocumentPage = Val.companion<LibraryDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: (self) =>
      repositoryPageContent({
        page: self.page,
        pages: repositoryDocs.pages,
        lang: self.lang,
        url: self.url,
        sourceRef: repositoryDocs.sourceCommit,
        renderer: markdownRenderer,
        fallbackNote: 'english',
      }),
  }))
  .build()

export function libraryDocumentPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return Result.sequence(
    libraryPages().flatMap((page) =>
      langs.map((lang) =>
        pipe(
          RepositoryPage.localized(page, lang),
          Result.andThen((localized) =>
            pipe(
              DocsPage.fields({
                lang,
                path: resolve('/[lang=lang]/library/[...document=html]', {
                  lang,
                  document: page.route,
                }),
                title: localized.title,
                llmsScope: LlmsScope.Library.create({}),
                searchable: page.searchable,
              }),
              Result.map((fields) =>
                LibraryDocumentPage.dyn<DocsPage>(LibraryDocumentPage.seal({ ...fields, page })),
              ),
            ),
          ),
        ),
      ),
    ),
  )
}
