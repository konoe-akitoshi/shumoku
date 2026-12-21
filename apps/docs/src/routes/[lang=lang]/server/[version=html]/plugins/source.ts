import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { type Dyn, Val } from 'valof'
import { pluginIndexContent, pluginIndexLabels } from '#lib/features/reference/plugins/plugins.js'
import { serverVersions } from '#lib/server/content.js'
import { langs } from '#lib/server/docs.js'
import {
  type DocsError,
  DocsPage,
  DocsPath,
  DocsServerMeta,
  PageSource,
  PageTitle,
  SearchIndexing,
  ServerVersionScope,
} from '#lib/server/page-source.js'
import { versionEntries } from '#lib/server/server-docs.js'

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
            const title = PageTitle.seal(labels.title)
            if (Result.isFailure(title)) return title

            const url = DocsPath.seal(
              resolve('/[lang=lang]/server/[version=html]/plugins', { lang, version }),
            )
            if (Result.isFailure(url)) return url

            return Result.succeed(
              ServerPluginIndexPage.dyn<DocsPage>(
                ServerPluginIndexPage.seal({
                  url: url.value,
                  lang,
                  title: title.value,
                  llmsScope,
                  search: SearchIndexing.Indexed.create({
                    scope: searchScope,
                    heading: title.value,
                  }),
                  server,
                }),
              ),
            )
          })
        }),
      ),
  }))
  .build()
