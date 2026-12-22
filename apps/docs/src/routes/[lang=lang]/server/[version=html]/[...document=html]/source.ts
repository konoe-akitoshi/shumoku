import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { RepositoryPage } from '#lib/domain/repository.ts'
import type { ServerDocsArtifact } from '#lib/domain/server-docs.ts'
import { Lang } from '#lib/domain/site.ts'
import { RepositoryLinks } from '#lib/features/article/article.ts'
import { repositoryDocs, serverVersions } from '#lib/server/content.ts'
import { repositoryPageContent } from '#lib/server/docs.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'

export const publishedServerPage = (page: RepositoryPage) =>
  !RepositoryPage.isOverview(page) && !RepositoryPage.isPrivate(page)

export const entries = () =>
  serverVersions.versions.flatMap((artifact) =>
    artifact.pages.filter(publishedServerPage).flatMap((page) =>
      Lang.all().map((lang) => ({
        lang,
        version: artifact.release.version,
        document: page.route,
      })),
    ),
  )

type ServerDocumentPage = Val<
  'ServerDocumentPage',
  { artifact: ServerDocsArtifact; page: RepositoryPage },
  DocsPage
>
const ServerDocumentPage = Val.companion<ServerDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: ({ artifact, page, lang, url }) =>
      repositoryPageContent({
        page,
        lang,
        url,
        links: RepositoryLinks.fromServerArtifact(repositoryDocs, artifact),
        channel: artifact.release.channel,
        fallbackNote: 'document',
      }),
  }))
  .build()

export function serverDocumentPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return ServerVersionScope.flatMapVersions(serverVersions, (artifact, scope) =>
    artifact.pages.filter(publishedServerPage).flatMap((page) =>
      Lang.all().map((lang) =>
        pipe(
          RepositoryPage.localized(page, lang),
          Result.andThen((localized) =>
            pipe(
              DocsPage.fields({
                ...scope,
                lang,
                path: resolve('/[lang=lang]/server/[version=html]/[...document=html]', {
                  lang,
                  version: artifact.release.version,
                  document: page.route,
                }),
                title: localized.title,
                searchable: page.searchable,
              }),
              Result.map((fields) =>
                ServerDocumentPage.dyn<DocsPage>(
                  ServerDocumentPage.seal({ ...fields, artifact, page }),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  )
}
