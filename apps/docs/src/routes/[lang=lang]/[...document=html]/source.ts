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

const projectPages = () =>
  repositoryDocs.pages.filter(
    ({ owner, publication }) => owner === 'project' && publication !== 'private',
  )

export const entries = () =>
  projectPages().flatMap((page) => langs.map((lang) => ({ lang, document: page.route })))

export function findDocument(document: string) {
  return projectPages().find(({ route }) => route === document)
}

type ProjectDocumentPage = Val<'ProjectDocumentPage', { pageId: RepositoryPageId }, DocsPage>
const ProjectDocumentPage = Val.companion<ProjectDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: async (self) => {
      const page = repositoryDocs.pages.find(({ id }) => id === self.pageId)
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
        pages: repositoryDocs.pages,
        lang: self.lang,
        url: self.url,
        sourceRef: repositoryDocs.sourceCommit,
        renderer: markdownRenderer,
        fallbackNote: 'document',
      })
    },
  }))
  .build()

type ProjectDocumentPageSource = Val<'ProjectDocumentPageSource', Record<never, never>, PageSource>
export const ProjectDocumentPageSource = Val.companion<ProjectDocumentPageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(
        projectPages().flatMap((page) =>
          langs.map((lang) =>
            pipe(
              RepositoryPage.localized(page, lang),
              Result.andThen((localized) => {
                return pipe(
                  Result.sequence({
                    title: PageTitle.seal(localized.title),
                    url: DocsPath.seal(
                      resolve('/[lang=lang]/[...document=html]', { lang, document: page.route }),
                    ),
                  }),
                  Result.map(({ title, url }) =>
                    ProjectDocumentPage.dyn<DocsPage>(
                      ProjectDocumentPage.seal({
                        url,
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
