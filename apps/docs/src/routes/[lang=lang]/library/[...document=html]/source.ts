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

const libraryPages = async () =>
  (await docsRuntime.models.loadRepositoryDocs()).pages.filter(
    ({ owner, route, publication }) =>
      owner === 'library' && route !== 'overview' && publication !== 'private',
  )

export const entries = async () =>
  (await libraryPages()).flatMap((page) => langs.map((lang) => ({ lang, document: page.route })))

export async function findDocument(document: string) {
  const model = await docsRuntime.models.loadRepositoryDocs()
  const page = (await libraryPages()).find(({ route }) => route === document)
  return page ? { page, model } : undefined
}

type LibraryDocumentPage = Val<'LibraryDocumentPage', { pageId: RepositoryPageId }, DocsPage>
const LibraryDocumentPage = Val.companion<LibraryDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: async (self) => {
      const model = await docsRuntime.models.loadRepositoryDocs()
      const page = model.pages.find(({ id }) => id === self.pageId)
      if (!page) throw new Error(`Library repository document not found: ${self.pageId}`)
      return repositoryPageContent({
        page,
        pages: model.pages,
        lang: self.lang,
        url: self.url,
        sourceRef: model.sourceCommit,
        renderer: docsRuntime.markdown,
        fallbackNote: 'english',
      })
    },
  }))
  .build()

type LibraryDocumentPageSource = Val<'LibraryDocumentPageSource', Record<never, never>, PageSource>
export const LibraryDocumentPageSource = Val.companion<LibraryDocumentPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) =>
      (await libraryPages()).flatMap((page) =>
        langs.map((lang) => {
          const localized = localizedPage(page, lang)
          const title = PageTitle.seal(localized.title)
          return LibraryDocumentPage.dyn<DocsPage>(
            LibraryDocumentPage.seal({
              url: DocsPath.seal(
                resolve('/[lang=lang]/library/[...document=html]', { lang, document: page.route }),
              ),
              lang,
              title,
              llmsScope: LlmsScope.Library.create({}),
              search: SearchIndexing.forPage(page.searchable, SearchScope.defaultScope(), title),
              server: undefined,
              pageId: RepositoryPageId.seal(page.id),
            }),
          )
        }),
      ),
  }))
  .build()
