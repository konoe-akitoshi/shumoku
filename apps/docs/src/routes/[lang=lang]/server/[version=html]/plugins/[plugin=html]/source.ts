import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { type Dyn, Val } from 'valof'
import { pluginDetailContent } from '#lib/features/reference/plugins/plugins.js'
import { langs } from '#lib/server/docs.js'
import { docsModels } from '#lib/server/instances.js'
import {
  type DocsError,
  DocsPage,
  DocsPath,
  DocsResourceNotFoundError,
  DocsServerMeta,
  PageSource,
  PageTitle,
  SearchIndexing,
  ServerVersionScope,
} from '#lib/server/page-source.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'

export const entries = async () =>
  unwrapResult(await docsModels.loadServerVersions()).versions.flatMap((artifact) =>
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
      const versions = await docsModels.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      const artifactResult = DocsServerMeta.requireArtifact(page.server, versions.value)
      if (Result.isFailure(artifactResult)) return artifactResult
      const artifact = artifactResult.value

      const plugin = artifact.references.plugins.plugins.find(
        ({ type }) => type === page.pluginType,
      )
      if (!plugin) {
        return Result.fail(
          new DocsResourceNotFoundError({
            kind: `Server ${artifact.release.version} plugin`,
            id: page.pluginType,
          }),
        )
      }

      return Result.succeed(
        pluginDetailContent(page.lang, page.url, plugin, artifact.release.channel),
      )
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
      const versions = await docsModels.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      return Result.sequence(
        versions.value.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, versions.value)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return artifact.references.plugins.plugins.flatMap((plugin) =>
            langs.map((lang) => {
              const title = PageTitle.seal(plugin.displayName)
              if (Result.isFailure(title)) return title

              const url = DocsPath.seal(
                resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', {
                  lang,
                  version,
                  plugin: plugin.type,
                }),
              )
              if (Result.isFailure(url)) return url

              return Result.succeed(
                ServerPluginDetailPage.dyn<DocsPage>(
                  ServerPluginDetailPage.seal({
                    url: url.value,
                    lang,
                    title: title.value,
                    llmsScope,
                    search: SearchIndexing.Indexed.create({
                      scope: searchScope,
                      heading: title.value,
                    }),
                    server,
                    pluginType: PluginType.seal(plugin.type),
                  }),
                ),
              )
            }),
          )
        }),
      )
    },
  }))
  .build()
