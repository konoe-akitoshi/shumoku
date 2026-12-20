import { resolve } from '$app/paths'
import { Val } from 'valof'
import { localizedPage } from '#lib/repository-docs.js'
import { langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  LlmsScope,
  PageSource,
  PageTitle,
  RepositoryPageId,
  repositoryPageContent,
  SearchIndexing,
  SearchScope,
} from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'

const editorPages = async () =>
  (await docsRuntime.models.loadRepositoryDocs()).pages.filter(
    ({ owner, publication }) => owner === 'editor' && publication !== 'private',
  )

const routeParam = (route: string) => (route === 'overview' ? '' : route)

export const entries = async () =>
  (await editorPages()).flatMap((page) =>
    langs.map((lang) => ({ lang, document: routeParam(page.route) })),
  )

export async function findDocument(document: string) {
  const model = await docsRuntime.models.loadRepositoryDocs()
  const page = (await editorPages()).find(({ route }) => routeParam(route) === document)
  return page ? { page, model } : undefined
}

type EditorDocumentPage = Val<'EditorDocumentPage', { pageId: RepositoryPageId }, DocsPage>
const EditorDocumentPage = Val.companion<EditorDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: async (self) => {
      const model = await docsRuntime.models.loadRepositoryDocs()
      const page = model.pages.find(({ id }) => id === self.pageId)
      if (!page) throw new Error(`Editor repository document not found: ${self.pageId}`)
      return repositoryPageContent({
        page,
        pages: model.pages,
        lang: self.lang,
        url: self.url,
        sourceRef: model.sourceCommit,
        renderer: docsRuntime.markdown,
        fallbackNote: 'document',
      })
    },
  }))
  .build()

type EditorDocumentPageSource = Val<'EditorDocumentPageSource', Record<never, never>, PageSource>
export const EditorDocumentPageSource = Val.companion<EditorDocumentPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) =>
      (await editorPages()).flatMap((page) =>
        langs.map((lang) => {
          const localized = localizedPage(page, lang)
          const title = PageTitle.seal(localized.title)
          return EditorDocumentPage.dyn<DocsPage>(
            EditorDocumentPage.seal({
              url: DocsPath.seal(
                resolve('/[lang=lang]/editor/[...document=html]', {
                  lang,
                  document: routeParam(page.route),
                }),
              ),
              lang,
              title,
              llmsScope: LlmsScope.Overview.create({}),
              search: SearchIndexing.forPage(page.searchable, SearchScope.defaultScope(), title),
              server: undefined,
              pageId: RepositoryPageId.seal(page.id),
            }),
          )
        }),
      ),
  }))
  .build()
