import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import type { PluginReference } from '#lib/domain/reference.ts'
import type { ServerDocsArtifact } from '#lib/domain/server-docs.ts'
import { pluginDetailContent } from '#lib/features/reference/plugins/plugins.ts'
import { serverVersions } from '#lib/server/content.ts'
import { DocsPath, PageTitle } from '#lib/server/docs-path.ts'
import { langs } from '#lib/server/docs.ts'
import { type DocsError, DocsPage, PageSource } from '#lib/server/page-source.ts'
import { SearchIndexing } from '#lib/server/search-indexing.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'

export const entries = () =>
  serverVersions.versions.flatMap((artifact) =>
    artifact.references.plugins.plugins.flatMap((plugin) =>
      langs.map((lang) => ({ lang, version: artifact.release.version, plugin: plugin.type })),
    ),
  )

type ServerPluginDetailPage = Val<
  'ServerPluginDetailPage',
  { artifact: ServerDocsArtifact; plugin: PluginReference },
  DocsPage
>
const ServerPluginDetailPage = Val.companion<ServerPluginDetailPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) =>
      Result.succeed(
        pluginDetailContent(page.lang, page.url, page.plugin, page.artifact.release.channel),
      ),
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
                      artifact,
                      plugin,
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
