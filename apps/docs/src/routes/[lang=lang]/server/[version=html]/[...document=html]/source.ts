import { resolve } from '$app/paths'
import { type Dyn, Val } from 'valof'
import { RepositoryPage } from '#lib/domain/repository.ts'
import type { ServerDocsArtifact } from '#lib/domain/server-docs.ts'
import { Lang } from '#lib/domain/site.ts'
import { RepositoryLinks } from '#lib/features/article/article.ts'
import { repositoryDocs, serverVersions } from '#lib/server/content.ts'
import { repositoryPageContent } from '#lib/server/docs.ts'
import { DocsPage } from '#lib/server/page-source.ts'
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

export function serverDocumentPages(): Dyn<DocsPage>[] {
  return ServerVersionScope.flatMapVersions(serverVersions, (artifact, scope) =>
    artifact.pages.filter(publishedServerPage).flatMap((page) =>
      Lang.all().map((lang) =>
        ServerDocumentPage.dyn<DocsPage>(
          ServerDocumentPage.seal({
            ...DocsPage.fields({
              ...scope,
              lang,
              path: resolve('/[lang=lang]/server/[version=html]/[...document=html]', {
                lang,
                version: artifact.release.version,
                document: page.route,
              }),
              title: RepositoryPage.localized(page, lang).title,
              searchable: page.searchable,
            }),
            artifact,
            page,
          }),
        ),
      ),
    ),
  )
}
