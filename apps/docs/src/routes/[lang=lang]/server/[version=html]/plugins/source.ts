import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { pluginIndexContent, pluginIndexLabels } from '#lib/features/reference/plugins/plugins.ts'
import { serverVersions } from '#lib/server/content.ts'
import { DocsPath, PageTitle } from '#lib/server/docs-path.ts'
import { langs } from '#lib/server/docs.ts'
import { type DocsError, DocsPage, PageSource } from '#lib/server/page-source.ts'
import { SearchIndexing } from '#lib/server/search-indexing.ts'
import { versionEntries } from '#lib/server/server-docs.ts'
import { DocsServerMeta } from '#lib/server/server-meta.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'

export const entries = versionEntries

type ServerPluginIndexPage = Val<'ServerPluginIndexPage', Record<never, never>, DocsPage>
const ServerPluginIndexPage = Val.companion<ServerPluginIndexPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const artifactResult = DocsServerMeta.requireArtifact(page.server, serverVersions)
      if (Result.isFailure(artifactResult)) return artifactResult
      const artifact = artifactResult.value

      const version = artifact.release.version

      return Result.succeed(
        pluginIndexContent(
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
        ),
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
    pages: (_self) =>
      Result.sequence(
        serverVersions.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, serverVersions)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return langs.map((lang) => {
            const labels = pluginIndexLabels(lang, artifact.references.plugins.plugins.length)
            return pipe(
              Result.sequence({
                title: PageTitle.seal(labels.title),
                url: DocsPath.seal(
                  resolve('/[lang=lang]/server/[version=html]/plugins', { lang, version }),
                ),
              }),
              Result.map(({ title, url }) =>
                ServerPluginIndexPage.dyn<DocsPage>(
                  ServerPluginIndexPage.seal({
                    url,
                    lang,
                    title,
                    llmsScope,
                    search: SearchIndexing.Indexed.create({
                      scope: searchScope,
                      heading: title,
                    }),
                    server,
                  }),
                ),
              ),
            )
          })
        }),
      ),
  }))
  .build()
