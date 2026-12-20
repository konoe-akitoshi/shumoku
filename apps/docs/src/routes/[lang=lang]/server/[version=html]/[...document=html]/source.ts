import { resolve } from '$app/paths'
import { localizedPage } from '#lib/repository-docs.js'
import { langs } from '#lib/server/docs.js'
import { loadRepositoryDocs, loadServerVersions } from '#lib/server/model.js'
import {
  type DocsPage,
  repositoryPageContent,
  serverMeta,
  serverSearchScope,
} from '#lib/server/page-source.js'

export const publishedServerPage = (route: string, publication: string | undefined) =>
  route !== 'overview' && publication !== 'private'

export const entries = async () =>
  (await loadServerVersions()).versions.flatMap((artifact) =>
    artifact.pages
      .filter(({ route, publication }) => publishedServerPage(route, publication))
      .flatMap((page) =>
        langs.map((lang) => ({ lang, version: artifact.release.version, document: page.route })),
      ),
  )

export async function pages(): Promise<DocsPage[]> {
  const [repositoryDocs, versions] = await Promise.all([loadRepositoryDocs(), loadServerVersions()])
  const nonServerPages = repositoryDocs.pages.filter(({ owner }) => owner !== 'server')
  return versions.versions.flatMap((artifact) => {
    const version = artifact.release.version
    const searchScope = serverSearchScope(artifact, versions)
    const server = serverMeta(artifact)
    const llmsScope = `server/${version}`
    const combinedPages = [...nonServerPages, ...artifact.pages]
    const sourceRef = artifact.release.tag ?? artifact.release.sourceCommit
    return artifact.pages
      .filter(({ route, publication }) => publishedServerPage(route, publication))
      .flatMap((page) =>
        langs.map((lang) => {
          const url = resolve('/[lang=lang]/server/[version=html]/[...document=html]', {
            lang,
            version,
            document: page.route,
          })
          const localized = localizedPage(page, lang)
          return {
            url,
            lang,
            title: localized.title,
            llmsScope,
            searchable: page.searchable,
            searchScope,
            server,
            content: () =>
              repositoryPageContent({
                page,
                pages: combinedPages,
                lang,
                url,
                sourceRef,
                serverVersion: version,
                channel: artifact.release.channel,
                fallbackNote: 'document',
              }),
          }
        }),
      )
  })
}
