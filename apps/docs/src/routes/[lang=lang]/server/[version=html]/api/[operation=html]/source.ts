import { resolve } from '$app/paths'
import { serverApiOperationContent } from '#lib/reference/server-api.js'
import { langs } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import { type DocsPage, serverMeta, serverSearchScope } from '#lib/server/page-source.js'

export const entries = async () =>
  (await loadServerVersions()).versions.flatMap((artifact) =>
    artifact.references.api.operations.flatMap((operation) =>
      langs.map((lang) => ({ lang, version: artifact.release.version, operation: operation.id })),
    ),
  )

export async function pages(): Promise<DocsPage[]> {
  const versions = await loadServerVersions()
  return versions.versions.flatMap((artifact) => {
    const version = artifact.release.version
    const searchScope = serverSearchScope(artifact, versions)
    const server = serverMeta(artifact)
    const llmsScope = `server/${version}`
    return artifact.references.api.operations.flatMap((operation) =>
      langs.map((lang) => {
        const url = resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
          lang,
          version,
          operation: operation.id,
        })
        return {
          url,
          lang,
          title: operation.summary,
          llmsScope,
          searchable: true,
          searchScope,
          server,
          content: () =>
            serverApiOperationContent(
              lang,
              url,
              artifact.references.api.api,
              operation,
              artifact.release.channel,
            ),
        }
      }),
    )
  })
}
