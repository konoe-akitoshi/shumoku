import { resolve } from '$app/paths'
import { type Dyn, Val } from 'valof'
import type { ServerDocsArtifact } from '#lib/domain/server-docs.ts'
import { Lang } from '#lib/domain/site.ts'
import { pluginIndexContent, pluginIndexLabels } from '#lib/features/reference/plugins/plugins.ts'
import { serverVersions } from '#lib/server/content.ts'
import { DocsPage } from '#lib/server/page-source.ts'
import { versionEntries } from '#lib/server/server-docs.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'

export const entries = versionEntries

type ServerPluginIndexPage = Val<
  'ServerPluginIndexPage',
  { artifact: ServerDocsArtifact },
  DocsPage
>
const ServerPluginIndexPage = Val.companion<ServerPluginIndexPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const { artifact } = page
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

export function serverPluginIndexPages(): Dyn<DocsPage>[] {
  return ServerVersionScope.flatMapVersions(serverVersions, (artifact, scope) =>
    Lang.all().map((lang) =>
      ServerPluginIndexPage.dyn<DocsPage>(
        ServerPluginIndexPage.seal({
          ...DocsPage.fields({
            ...scope,
            lang,
            path: resolve('/[lang=lang]/server/[version=html]/plugins', {
              lang,
              version: artifact.release.version,
            }),
            title: pluginIndexLabels(lang, artifact.references.plugins.plugins.length).title,
          }),
          artifact,
        }),
      ),
    ),
  )
}
