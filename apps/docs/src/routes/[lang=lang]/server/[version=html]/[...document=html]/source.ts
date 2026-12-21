import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { RepositoryPage } from '#lib/domain/repository.js'
import { repositoryDocs, serverVersions } from '#lib/server/content.js'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { langs, repositoryPageContent, RepositoryPageId } from '#lib/server/docs.js'
import { markdownRenderer } from '#lib/server/markdown-renderer.js'
import {
  type DocsError,
  DocsPage,
  DocsResourceNotFoundError,
  PageSource,
} from '#lib/server/page-source.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'
import { DocsServerMeta } from '#lib/server/server-meta.js'
import { ServerVersionScope } from '#lib/server/server-version-scope.js'

export const publishedServerPage = (route: string, publication: string | undefined) =>
  route !== 'overview' && publication !== 'private'

export const entries = () =>
  serverVersions.versions.flatMap((artifact) =>
    artifact.pages
      .filter(({ route, publication }) => publishedServerPage(route, publication))
      .flatMap((page) =>
        langs.map((lang) => ({ lang, version: artifact.release.version, document: page.route })),
      ),
  )

type ServerDocumentPage = Val<'ServerDocumentPage', { pageId: RepositoryPageId }, DocsPage>
const ServerDocumentPage = Val.companion<ServerDocumentPage>()
  .implTrait(DocsPage, () => ({
    content: async (self) => {
      const artifactResult = DocsServerMeta.requireArtifact(self.server, serverVersions)
      if (Result.isFailure(artifactResult)) return artifactResult
      const artifact = artifactResult.value

      const page = artifact.pages.find(({ id }) => id === self.pageId)
      if (!page) {
        return Result.fail(
          new DocsResourceNotFoundError({
            kind: `Server ${artifact.release.version} repository document`,
            id: self.pageId,
          }),
        )
      }

      const nonServerPages = repositoryDocs.pages.filter(({ owner }) => owner !== 'server')
      const combinedPages = [...nonServerPages, ...artifact.pages]
      const sourceRef = artifact.release.tag ?? artifact.release.sourceCommit

      return repositoryPageContent({
        page,
        pages: combinedPages,
        lang: self.lang,
        url: self.url,
        sourceRef,
        renderer: markdownRenderer,
        ...(self.server
          ? { serverVersion: self.server.version, channel: self.server.channel }
          : {}),
        fallbackNote: 'document',
      })
    },
  }))
  .build()

type ServerDocumentPageSource = Val<'ServerDocumentPageSource', Record<never, never>, PageSource>
export const ServerDocumentPageSource = Val.companion<ServerDocumentPageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(
        serverVersions.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, serverVersions)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return artifact.pages
            .filter(({ route, publication }) => publishedServerPage(route, publication))
            .flatMap((page) =>
              langs.map((lang) =>
                pipe(
                  RepositoryPage.localized(page, lang),
                  Result.andThen((localized) => {
                    return pipe(
                      Result.sequence({
                        title: PageTitle.seal(localized.title),
                        url: DocsPath.seal(
                          resolve('/[lang=lang]/server/[version=html]/[...document=html]', {
                            lang,
                            version,
                            document: page.route,
                          }),
                        ),
                      }),
                      Result.map(({ title, url }) =>
                        ServerDocumentPage.dyn<DocsPage>(
                          ServerDocumentPage.seal({
                            url,
                            lang,
                            title,
                            llmsScope,
                            search: SearchIndexing.forPage(page.searchable, searchScope, title),
                            server,
                            pageId: RepositoryPageId.seal(page.id),
                          }),
                        ),
                      ),
                    )
                  }),
                ),
              ),
            )
        }),
      ),
  }))
  .build()
