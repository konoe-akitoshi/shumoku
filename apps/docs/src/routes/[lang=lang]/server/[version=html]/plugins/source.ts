import { resolve } from '$app/paths'
import { Val } from 'valof'
import { pluginIndexContent, pluginIndexLabels } from '#lib/reference/plugins.js'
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

type ServerPluginIndexPage = Val<'ServerPluginIndexPage', Record<never, never>, DocsPage>
const ServerPluginIndexPage = Val.companion<ServerPluginIndexPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const versions = await docsRuntime.models.loadServerVersions()
      const artifact = DocsServerMeta.requireArtifact(page.server, versions)
      const version = artifact.release.version
      return pluginIndexContent(
        page.lang,
        page.url,
        artifact.references.plugins,
        (plugin) =>
          resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', {
            lang: page.lang,
            version,
            plugin,
          }),
        artifact.release.channel,
      )
    },
  }))
  .build()

type ServerPluginIndexPageSource = Val<
  'ServerPluginIndexPageSource',
  Record<never, never>,
  PageSource
>
export const ServerPluginIndexPageSource = Val.companion<ServerPluginIndexPageSource>()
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
          const labels = pluginIndexLabels(lang, artifact.references.plugins.plugins.length)
          const title = PageTitle.seal(labels.title)
          return ServerPluginIndexPage.dyn<DocsPage>(
            ServerPluginIndexPage.seal({
              url: DocsPath.seal(
                resolve('/[lang=lang]/server/[version=html]/plugins', { lang, version }),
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
