import { resolve } from '$app/paths'
import { Val } from 'valof'
import { localizedPage } from '#lib/repository-docs.js'
import { langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  DocsServerMeta,
  PageSource,
  PageTitle,
  RepositoryPageId,
  repositoryPageContent,
  SearchIndexing,
  ServerVersionScope,
} from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'

export const publishedServerPage = (route: string, publication: string | undefined) =>
  route !== 'overview' && publication !== 'private'

export const entries = async () =>
  (await docsRuntime.models.loadServerVersions()).versions.flatMap((artifact) =>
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
        docsRuntime.models.loadRepositoryDocs(),
        docsRuntime.models.loadServerVersions(),
      ])
      const artifact = DocsServerMeta.requireArtifact(self.server, versions)
      const page = artifact.pages.find(({ id }) => id === self.pageId)
      if (!page) {
        throw new Error(
          `Server ${artifact.release.version} repository document not found: ${self.pageId}`,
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
        renderer: docsRuntime.markdown,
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
      const versions = await docsRuntime.models.loadServerVersions()
      return versions.versions.flatMap((artifact) => {
        const version = artifact.release.version
        const { server, searchScope, llmsScope } = ServerVersionScope.fromArtifact(
          artifact,
          versions,
        )
        return artifact.pages
          .filter(({ route, publication }) => publishedServerPage(route, publication))
          .flatMap((page) =>
            langs.map((lang) => {
              const localized = localizedPage(page, lang)
              const title = PageTitle.seal(localized.title)
              return ServerDocumentPage.dyn<DocsPage>(
                ServerDocumentPage.seal({
                  url: DocsPath.seal(
                    resolve('/[lang=lang]/server/[version=html]/[...document=html]', {
                      lang,
                      version,
                      document: page.route,
                    }),
                  ),
                  lang,
                  title,
                  llmsScope,
                  search: SearchIndexing.forPage(page.searchable, searchScope, title),
                  server,
                  pageId: RepositoryPageId.seal(page.id),
                }),
              )
            }),
          )
      })
    },
  }))
  .build()
