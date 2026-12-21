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

const libraryPages = () =>
  flow(
    docsModels.loadRepositoryDocs(),
    Result.map((model) =>
      model.pages.filter(
        ({ owner, route, publication }) =>
          owner === 'library' && route !== 'overview' && publication !== 'private',
      ),
    ),
  )

export const entries = async () =>
  unwrapResult(await libraryPages()).flatMap((page) =>
    langs.map((lang) => ({ lang, document: page.route })),
  )

export async function findDocument(document: string) {
  const model = unwrapResult(await docsModels.loadRepositoryDocs())
  const page = unwrapResult(await libraryPages()).find(({ route }) => route === document)

  return page ? { page, model } : undefined
}

type LibraryDocumentPage = Val<'LibraryDocumentPage', { pageId: RepositoryPageId }, DocsPage>
const LibraryDocumentPage = Val.companion<LibraryDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: async (self) => {
      const model = await docsModels.loadRepositoryDocs()
      if (Result.isFailure(model)) return model

      const page = model.value.pages.find(({ id }) => id === self.pageId)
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
        pages: model.value.pages,
        lang: self.lang,
        url: self.url,
        sourceRef: model.value.sourceCommit,
        renderer: markdownRenderer,
        fallbackNote: 'english',
      })
    },
  }))
  .build()

type LibraryDocumentPageSource = Val<'LibraryDocumentPageSource', Record<never, never>, PageSource>
export const LibraryDocumentPageSource = Val.companion<LibraryDocumentPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const pages = await libraryPages()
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
                  resolve('/[lang=lang]/library/[...document=html]', {
                    lang,
                    document: page.route,
                  }),
                )
                if (Result.isFailure(url)) return url

                return Result.succeed(
                  LibraryDocumentPage.dyn<DocsPage>(
                    LibraryDocumentPage.seal({
                      url: url.value,
                      lang,
                      title: title.value,
                      llmsScope: LlmsScope.Library.create({}),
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
