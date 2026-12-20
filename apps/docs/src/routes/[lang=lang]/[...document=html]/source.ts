import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { flow, pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { localizedPage } from '#lib/features/repository-docs/repository-docs.js'
import { langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  DocsResourceNotFoundError,
  LlmsScope,
  PageSource,
  PageTitle,
  RepositoryPageId,
  repositoryPageContent,
  SearchIndexing,
  SearchScope,
} from '#lib/server/page-source.js'
import { docsRuntime, unwrapResult } from '#lib/server/runtime.js'

const projectPages = () =>
  flow(
    docsRuntime.models.loadRepositoryDocs(),
    Result.map((model) =>
      model.pages.filter(
        ({ owner, publication }) => owner === 'project' && publication !== 'private',
      ),
    ),
  )

export const entries = async () =>
  unwrapResult(await projectPages()).flatMap((page) =>
    langs.map((lang) => ({ lang, document: page.route })),
  )

export async function findDocument(document: string) {
  const model = unwrapResult(await docsRuntime.models.loadRepositoryDocs())
  const page = unwrapResult(await projectPages()).find(({ route }) => route === document)

  return page ? { page, model } : undefined
}

type ProjectDocumentPage = Val<'ProjectDocumentPage', { pageId: RepositoryPageId }, DocsPage>
const ProjectDocumentPage = Val.companion<ProjectDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: async (self) => {
      const model = await docsRuntime.models.loadRepositoryDocs()
      if (Result.isFailure(model)) return model

      const page = model.value.pages.find(({ id }) => id === self.pageId)
      if (!page) {
        return Result.fail(
          new DocsResourceNotFoundError({
            kind: 'Project repository document',
            id: self.pageId,
          }),
        )
      }

      return repositoryPageContent({
        page,
        pages: model.value.pages,
        lang: self.lang,
        url: self.url,
        sourceRef: model.value.sourceCommit,
        renderer: docsRuntime.markdown,
        fallbackNote: 'document',
      })
    },
  }))
  .build()

type ProjectDocumentPageSource = Val<'ProjectDocumentPageSource', Record<never, never>, PageSource>
export const ProjectDocumentPageSource = Val.companion<ProjectDocumentPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const pages = await projectPages()
      if (Result.isFailure(pages)) return pages

      return Result.sequence(
        pages.value.flatMap((page) =>
          langs.map((lang) =>
            pipe(
              localizedPage(page, lang),
              Result.map((localized) => {
                const title = PageTitle.seal(localized.title)

                return ProjectDocumentPage.dyn<DocsPage>(
                  ProjectDocumentPage.seal({
                    url: DocsPath.seal(
                      resolve('/[lang=lang]/[...document=html]', { lang, document: page.route }),
                    ),
                    lang,
                    title,
                    llmsScope: LlmsScope.Overview.create({}),
                    search: SearchIndexing.forPage(
                      page.searchable,
                      SearchScope.defaultScope(),
                      title,
                    ),
                    server: undefined,
                    pageId: RepositoryPageId.seal(page.id),
                  }),
                )
              }),
            ),
          ),
        ),
      )
    },
  }))
  .build()
