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

const editorPages = () =>
  repositoryDocs.pages.filter((page) => page.owner === 'editor' && !RepositoryPage.isPrivate(page))

const routeParam = (page: RepositoryPage) => (RepositoryPage.isOverview(page) ? '' : page.route)

export const entries = () =>
  editorPages().flatMap((page) => langs.map((lang) => ({ lang, document: routeParam(page) })))

export function findDocument(document: string) {
  return editorPages().find((page) => routeParam(page) === document)
}

type EditorDocumentPage = Val<'EditorDocumentPage', { page: RepositoryPage }, DocsPage>
const EditorDocumentPage = Val.companion<EditorDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: (self) =>
      repositoryPageContent({
        page: self.page,
        pages: repositoryDocs.pages,
        lang: self.lang,
        url: self.url,
        sourceRef: repositoryDocs.sourceCommit,
        renderer: markdownRenderer,
        fallbackNote: 'document',
      }),
  }))
  .build()

export function editorDocumentPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return Result.sequence(
    editorPages().flatMap((page) =>
      langs.map((lang) =>
        pipe(
          RepositoryPage.localized(page, lang),
          Result.andThen((localized) =>
            pipe(
              DocsPage.fields({
                lang,
                path: resolve('/[lang=lang]/editor/[...document=html]', {
                  lang,
                  document: routeParam(page),
                }),
                title: localized.title,
                llmsScope: LlmsScope.Overview.create({}),
                searchable: page.searchable,
              }),
              Result.map((fields) =>
                EditorDocumentPage.dyn<DocsPage>(EditorDocumentPage.seal({ ...fields, page })),
              ),
            ),
          ),
        ),
      ),
    ),
  )
}
