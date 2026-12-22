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

const projectPages = () =>
  repositoryDocs.pages.filter((page) => page.owner === 'project' && !RepositoryPage.isPrivate(page))

export const entries = () =>
  projectPages().flatMap((page) => langs.map((lang) => ({ lang, document: page.route })))

export function findDocument(document: string) {
  return projectPages().find(({ route }) => route === document)
}

type ProjectDocumentPage = Val<'ProjectDocumentPage', { page: RepositoryPage }, DocsPage>
const ProjectDocumentPage = Val.companion<ProjectDocumentPage>()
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

export function projectDocumentPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return Result.sequence(
    projectPages().flatMap((page) =>
      langs.map((lang) =>
        pipe(
          RepositoryPage.localized(page, lang),
          Result.andThen((localized) =>
            pipe(
              DocsPage.fields({
                lang,
                path: resolve('/[lang=lang]/[...document=html]', { lang, document: page.route }),
                title: localized.title,
                llmsScope: LlmsScope.Overview.create({}),
                searchable: page.searchable,
              }),
              Result.map((fields) =>
                ProjectDocumentPage.dyn<DocsPage>(ProjectDocumentPage.seal({ ...fields, page })),
              ),
            ),
          ),
        ),
      ),
    ),
  )
}
