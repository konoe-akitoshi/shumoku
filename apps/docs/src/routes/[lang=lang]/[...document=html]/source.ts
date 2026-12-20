import { resolve } from '$app/paths'
import { Val } from 'valof'
import { localizedPage } from '#lib/repository-docs.js'
import { langs } from '#lib/server/docs.js'
import { loadRepositoryDocs } from '#lib/server/model.js'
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

const projectPages = async () =>
  (await loadRepositoryDocs()).pages.filter(
    ({ owner, publication }) => owner === 'project' && publication !== 'private',
  )

export const entries = async () =>
  (await projectPages()).flatMap((page) => langs.map((lang) => ({ lang, document: page.route })))

export async function findDocument(document: string) {
  const model = await loadRepositoryDocs()
  const page = (await projectPages()).find(({ route }) => route === document)
  return page ? { page, model } : undefined
}

type ProjectDocumentPage = Val<'ProjectDocumentPage', { pageId: RepositoryPageId }, DocsPage>
const ProjectDocumentPage = Val.companion<ProjectDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: async (self) => {
      const model = await loadRepositoryDocs()
      const page = model.pages.find(({ id }) => id === self.pageId)
      if (!page) throw new Error(`Project repository document not found: ${self.pageId}`)
      return repositoryPageContent({
        page,
        pages: model.pages,
        lang: self.lang,
        url: self.url,
        sourceRef: model.sourceCommit,
        fallbackNote: 'document',
      })
    },
  }))
  .build()

type ProjectDocumentPageSource = Val<'ProjectDocumentPageSource', Record<never, never>, PageSource>
export const ProjectDocumentPageSource = Val.companion<ProjectDocumentPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) =>
      (await projectPages()).flatMap((page) =>
        langs.map((lang) => {
          const localized = localizedPage(page, lang)
          const title = PageTitle.seal(localized.title)
          return ProjectDocumentPage.dyn<DocsPage>(
            ProjectDocumentPage.seal({
              url: DocsPath.seal(
                resolve('/[lang=lang]/[...document=html]', { lang, document: page.route }),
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
