import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import type { PluginReference } from '#lib/domain/reference.ts'
import type { ServerDocsArtifact } from '#lib/domain/server-docs.ts'
import { Lang } from '#lib/domain/site.ts'
import { pluginDetailContent } from '#lib/features/reference/plugins/plugins.ts'
import { serverVersions } from '#lib/server/content.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'

export const entries = () =>
  serverVersions.versions.flatMap((artifact) =>
    artifact.references.plugins.plugins.flatMap((plugin) =>
      Lang.all().map((lang) => ({ lang, version: artifact.release.version, plugin: plugin.type })),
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

export function serverPluginDetailPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return ServerVersionScope.flatMapVersions(serverVersions, (artifact, scope) =>
    artifact.references.plugins.plugins.flatMap((plugin) =>
      Lang.all().map((lang) =>
        pipe(
          DocsPage.fields({
            ...scope,
            lang,
            path: resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', {
              lang,
              version: artifact.release.version,
              plugin: plugin.type,
            }),
            title: plugin.displayName,
          }),
          Result.map((fields) =>
            ServerPluginDetailPage.dyn<DocsPage>(
              ServerPluginDetailPage.seal({ ...fields, artifact, plugin }),
            ),
          ),
        ),
      ),
    ),
  )
}
