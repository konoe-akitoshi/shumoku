import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { pluginDetailContent } from '#lib/features/reference/plugins/plugins.js'
import { serverVersions } from '#lib/server/content.js'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { langs } from '#lib/server/docs.js'
import {
  type DocsError,
  DocsPage,
  DocsResourceNotFoundError,
  PageSource,
} from '#lib/server/page-source.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'
import { DocsServerMeta } from '#lib/server/server-meta.js'
import { ServerVersionScope } from '#lib/server/server-version-scope.js'

export const entries = () =>
  serverVersions.versions.flatMap((artifact) =>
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
      const artifactResult = DocsServerMeta.requireArtifact(page.server, serverVersions)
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
    pages: (_self) =>
      Result.sequence(
        serverVersions.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, serverVersions)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return artifact.references.plugins.plugins.flatMap((plugin) =>
            langs.map((lang) => {
              return pipe(
                Result.sequence({
                  title: PageTitle.seal(plugin.displayName),
                  url: DocsPath.seal(
                    resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', {
                      lang,
                      version,
                      plugin: plugin.type,
                    }),
                  ),
                }),
                Result.map(({ title, url }) =>
                  ServerPluginDetailPage.dyn<DocsPage>(
                    ServerPluginDetailPage.seal({
                      url,
                      lang,
                      title,
                      llmsScope,
                      search: SearchIndexing.Indexed.create({
                        scope: searchScope,
                        heading: title,
                      }),
                      server,
                      pluginType: PluginType.seal(plugin.type),
                    }),
                  ),
                ),
              )
            }),
          )
        }),
      ),
  }))
  .build()
