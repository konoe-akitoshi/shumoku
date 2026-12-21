import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { localizedPage } from '#lib/features/article/article.js'
import { langs } from '#lib/server/docs.js'
import { docsModels, markdownRenderer } from '#lib/server/instances.js'
import {
  type DocsError,
  DocsPage,
  DocsPath,
  DocsResourceNotFoundError,
  DocsServerMeta,
  PageSource,
  PageTitle,
  RepositoryPageId,
  repositoryPageContent,
  SearchIndexing,
  ServerVersionScope,
} from '#lib/server/page-source.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'

export const publishedServerPage = (route: string, publication: string | undefined) =>
  route !== 'overview' && publication !== 'private'

export const entries = async () =>
  unwrapResult(await docsModels.loadServerVersions()).versions.flatMap((artifact) =>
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
      const [repositoryDocs, versions] = await Promise.all([
        docsModels.loadRepositoryDocs(),
        docsModels.loadServerVersions(),
      ])
      if (Result.isFailure(repositoryDocs)) return repositoryDocs
      if (Result.isFailure(versions)) return versions

      const artifactResult = DocsServerMeta.requireArtifact(self.server, versions.value)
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

      const nonServerPages = repositoryDocs.value.pages.filter(({ owner }) => owner !== 'server')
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
    pages: async (_self) => {
      const versions = await docsModels.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      return Result.sequence(
        versions.value.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, versions.value)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return artifact.pages
            .filter(({ route, publication }) => publishedServerPage(route, publication))
            .flatMap((page) =>
              langs.map((lang) =>
                pipe(
                  localizedPage(page, lang),
                  Result.andThen((localized) => {
                    const title = PageTitle.seal(localized.title)
                    if (Result.isFailure(title)) return title

                    const url = DocsPath.seal(
                      resolve('/[lang=lang]/server/[version=html]/[...document=html]', {
                        lang,
                        version,
                        document: page.route,
                      }),
                    )
                    if (Result.isFailure(url)) return url

                    return Result.succeed(
                      ServerDocumentPage.dyn<DocsPage>(
                        ServerDocumentPage.seal({
                          url: url.value,
                          lang,
                          title: title.value,
                          llmsScope,
                          search: SearchIndexing.forPage(page.searchable, searchScope, title.value),
                          server,
                          pageId: RepositoryPageId.seal(page.id),
                        }),
                      ),
                    )
                  }),
                ),
              ),
            )
        }),
      )
    },
  }))
  .build()
