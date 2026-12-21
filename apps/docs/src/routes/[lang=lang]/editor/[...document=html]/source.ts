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

const editorPages = () =>
  flow(
    docsModels.loadRepositoryDocs(),
    Result.map((model) =>
      model.pages.filter(
        ({ owner, publication }) => owner === 'editor' && publication !== 'private',
      ),
    ),
  )

const routeParam = (route: string) => (route === 'overview' ? '' : route)

export const entries = async () =>
  unwrapResult(await editorPages()).flatMap((page) =>
    langs.map((lang) => ({ lang, document: routeParam(page.route) })),
  )

export async function findDocument(document: string) {
  const model = unwrapResult(await docsModels.loadRepositoryDocs())
  const page = unwrapResult(await editorPages()).find(({ route }) => routeParam(route) === document)

  return page ? { page, model } : undefined
}

type EditorDocumentPage = Val<'EditorDocumentPage', { pageId: RepositoryPageId }, DocsPage>
const EditorDocumentPage = Val.companion<EditorDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: async (self) => {
      const model = await docsModels.loadRepositoryDocs()
      if (Result.isFailure(model)) return model

      const page = model.value.pages.find(({ id }) => id === self.pageId)
      if (!page) {
        return Result.fail(
          new DocsResourceNotFoundError({
            kind: 'Editor repository document',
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

type EditorDocumentPageSource = Val<'EditorDocumentPageSource', Record<never, never>, PageSource>
export const EditorDocumentPageSource = Val.companion<EditorDocumentPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const pages = await editorPages()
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
                  resolve('/[lang=lang]/editor/[...document=html]', {
                    lang,
                    document: routeParam(page.route),
                  }),
                )
                if (Result.isFailure(url)) return url

                return Result.succeed(
                  EditorDocumentPage.dyn<DocsPage>(
                    EditorDocumentPage.seal({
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
