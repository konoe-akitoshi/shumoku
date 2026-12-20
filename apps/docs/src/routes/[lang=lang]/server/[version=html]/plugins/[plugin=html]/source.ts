import { resolve } from '$app/paths'
import { Val } from 'valof'
import { pluginDetailContent } from '#lib/reference/plugins.js'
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

export const entries = async () =>
  (await docsRuntime.models.loadServerVersions()).versions.flatMap((artifact) =>
    artifact.references.plugins.plugins.flatMap((plugin) =>
      langs.map((lang) => ({ lang, version: artifact.release.version, plugin: plugin.type })),
    ),
  )

type PluginType = Val<'PluginType', string>
const PluginType = Val.companion<PluginType>().build()

type ServerPluginDetailPage = Val<'ServerPluginDetailPage', { pluginType: PluginType }, DocsPage>
const ServerPluginDetailPage = Val.companion<ServerPluginDetailPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const versions = await docsRuntime.models.loadServerVersions()
      const artifact = DocsServerMeta.requireArtifact(page.server, versions)
      const plugin = artifact.references.plugins.plugins.find(
        ({ type }) => type === page.pluginType,
      )
      if (!plugin) {
        throw new Error(`Server ${artifact.release.version} plugin not found: ${page.pluginType}`)
      }
      return pluginDetailContent(page.lang, page.url, plugin, artifact.release.channel)
    },
  }))
  .build()

type ServerPluginDetailPageSource = Val<
  'ServerPluginDetailPageSource',
  Record<never, never>,
  PageSource
>
export const ServerPluginDetailPageSource = Val.companion<ServerPluginDetailPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const versions = await docsRuntime.models.loadServerVersions()
      return versions.versions.flatMap((artifact) => {
        const version = artifact.release.version
        const { server, searchScope, llmsScope } = ServerVersionScope.fromArtifact(
          artifact,
          versions,
        )
        return artifact.references.plugins.plugins.flatMap((plugin) =>
          langs.map((lang) => {
            const title = PageTitle.seal(plugin.displayName)
            return ServerPluginDetailPage.dyn<DocsPage>(
              ServerPluginDetailPage.seal({
                url: DocsPath.seal(
                  resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', {
                    lang,
                    version,
                    plugin: plugin.type,
                  }),
                ),
                lang,
                title,
                llmsScope,
                search: SearchIndexing.Indexed.create({ scope: searchScope, heading: title }),
                server,
                pluginType: PluginType.seal(plugin.type),
              }),
            )
          }),
        )
      })
    },
  }))
  .build()
