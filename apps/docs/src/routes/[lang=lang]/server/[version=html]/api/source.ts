import { resolve } from '$app/paths'
import { serverApiIndexContent, serverApiIndexLabels } from '#lib/reference/server-api.js'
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
      const url = resolve('/[lang=lang]/server/[version=html]/api', { lang, version })
      const labels = serverApiIndexLabels(lang, artifact.references.api.operations.length)
      return {
        url,
        lang,
        title: labels.title,
        llmsScope,
        searchable: true,
        searchScope,
        server,
        content: () =>
          serverApiIndexContent(
            lang,
            url,
            artifact.references.api,
            (operation) =>
              resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
                lang,
                version,
                operation,
              }),
            artifact.release.channel,
          ),
      }
    })
  })
}
