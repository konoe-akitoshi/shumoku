import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { flow, pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { localizedPage } from '#lib/features/article/article.js'
import { langs } from '#lib/server/docs.js'
import { docsModels, markdownRenderer } from '#lib/server/instances.js'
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
import { unwrapResult } from '#lib/server/unwrap-result.js'

const projectPages = () =>
  flow(
    docsModels.loadRepositoryDocs(),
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
  const model = unwrapResult(await docsModels.loadRepositoryDocs())
  const page = unwrapResult(await projectPages()).find(({ route }) => route === document)

  return page ? { page, model } : undefined
}

type ProjectDocumentPage = Val<'ProjectDocumentPage', { pageId: RepositoryPageId }, DocsPage>
const ProjectDocumentPage = Val.companion<ProjectDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: async (self) => {
      const model = await docsModels.loadRepositoryDocs()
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
        renderer: markdownRenderer,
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
              Result.andThen((localized) => {
                const title = PageTitle.seal(localized.title)
                if (Result.isFailure(title)) return title

                const url = DocsPath.seal(
                  resolve('/[lang=lang]/[...document=html]', { lang, document: page.route }),
                )
                if (Result.isFailure(url)) return url

                return Result.succeed(
                  ProjectDocumentPage.dyn<DocsPage>(
                    ProjectDocumentPage.seal({
                      url: url.value,
                      lang,
                      title: title.value,
                      llmsScope: LlmsScope.Overview.create({}),
                      search: SearchIndexing.forPage(
                        page.searchable,
                        SearchScope.defaultScope(),
                        title.value,
                      ),
                      server: undefined,
                      pageId: RepositoryPageId.seal(page.id),
                    }),
                  ),
                )
              }),
            ),
          ),
        ),
      )
    },
  }))
  .build()
