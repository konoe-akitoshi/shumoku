import { resolve } from '$app/paths'
import { Val } from 'valof'
import { serverApiIndexContent, serverApiIndexLabels } from '#lib/reference/server-api.js'
import { langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  DocsServerMeta,
  PageSource,
  PageTitle,
  SearchIndexing,
  ServerVersionScope,
} from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'
import { versionEntries } from '#lib/server/server-docs.js'

export const entries = versionEntries

type ServerApiIndexPage = Val<'ServerApiIndexPage', Record<never, never>, DocsPage>
const ServerApiIndexPage = Val.companion<ServerApiIndexPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const versions = await docsRuntime.models.loadServerVersions()
      const artifact = DocsServerMeta.requireArtifact(page.server, versions)
      const version = artifact.release.version
      return serverApiIndexContent(
        page.lang,
        page.url,
        artifact.references.api,
        (operation) =>
          resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
            lang: page.lang,
            version,
            operation,
          }),
        artifact.release.channel,
      )
    },
  }))
  .build()

type ServerApiIndexPageSource = Val<'ServerApiIndexPageSource', Record<never, never>, PageSource>
export const ServerApiIndexPageSource = Val.companion<ServerApiIndexPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const versions = await docsRuntime.models.loadServerVersions()
      return versions.versions.flatMap((artifact) => {
        const version = artifact.release.version
        const { server, searchScope, llmsScope } = ServerVersionScope.fromArtifact(
          artifact,
          versions,
        )
        return langs.map((lang) => {
          const labels = serverApiIndexLabels(lang, artifact.references.api.operations.length)
          const title = PageTitle.seal(labels.title)
          return ServerApiIndexPage.dyn<DocsPage>(
            ServerApiIndexPage.seal({
              url: DocsPath.seal(
                resolve('/[lang=lang]/server/[version=html]/api', { lang, version }),
              ),
              lang,
              title,
              llmsScope,
              search: SearchIndexing.Indexed.create({ scope: searchScope, heading: title }),
              server,
            }),
          )
        })
      })
    },
  }))
  .build()
