import { resolve } from '$app/paths'
import { pluginDetailContent } from '#lib/reference/plugins.js'
import { langs } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import { type DocsPage, serverMeta, serverSearchScope } from '#lib/server/page-source.js'

export const entries = async () =>
  (await loadServerVersions()).versions.flatMap((artifact) =>
    artifact.references.plugins.plugins.flatMap((plugin) =>
      langs.map((lang) => ({ lang, version: artifact.release.version, plugin: plugin.type })),
    ),
  )

export async function pages(): Promise<DocsPage[]> {
  const versions = await loadServerVersions()
  return versions.versions.flatMap((artifact) => {
    const version = artifact.release.version
    const searchScope = serverSearchScope(artifact, versions)
    const server = serverMeta(artifact)
    const llmsScope = `server/${version}`
    return artifact.references.plugins.plugins.flatMap((plugin) =>
      langs.map((lang) => {
        const url = resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', {
          lang,
          version,
          plugin: plugin.type,
        })
        return {
          url,
          lang,
          title: plugin.displayName,
          llmsScope,
          searchable: true,
          searchScope,
          server,
          content: () => pluginDetailContent(lang, url, plugin, artifact.release.channel),
        }
      }),
    )
  })
}
