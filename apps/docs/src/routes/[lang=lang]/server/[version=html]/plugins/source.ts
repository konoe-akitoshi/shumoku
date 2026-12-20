import { resolve } from '$app/paths'
import { pluginIndexContent, pluginIndexLabels } from '#lib/reference/plugins.js'
import { langs } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import { type DocsPage, serverMeta, serverSearchScope } from '#lib/server/page-source.js'
import { versionEntries } from '#lib/server/server-docs.js'

export const entries = versionEntries

export async function pages(): Promise<DocsPage[]> {
  const versions = await loadServerVersions()
  return versions.versions.flatMap((artifact) => {
    const version = artifact.release.version
    const searchScope = serverSearchScope(artifact, versions)
    const server = serverMeta(artifact)
    const llmsScope = `server/${version}`
    return langs.map((lang) => {
      const url = resolve('/[lang=lang]/server/[version=html]/plugins', { lang, version })
      const labels = pluginIndexLabels(lang, artifact.references.plugins.plugins.length)
      return {
        url,
        lang,
        title: labels.title,
        llmsScope,
        searchable: true,
        searchScope,
        server,
        content: () =>
          pluginIndexContent(
            lang,
            url,
            artifact.references.plugins,
            (plugin) =>
              resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', {
                lang,
                version,
                plugin,
              }),
            artifact.release.channel,
          ),
      }
    })
  })
}
