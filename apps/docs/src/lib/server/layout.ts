import { resolve } from '$app/paths'
import { docsNavigation, docsSections } from '#lib/navigation.js'
import { localizedPage, repositoryPagePath } from '#lib/repository-docs.js'
import { correspondingServerPage, type ServerVersionContext } from '#lib/server-version.js'
import { loadRepositoryDocs, loadServerVersions } from '#lib/server/model.js'
import { selectedServerUrl } from '#lib/server/page-source.js'
import { type Lang, pageTitle, siteUrl } from '#lib/site.js'

export interface LayoutInput {
  title: string
  description: string
  lang: Lang
  pathname: string
  server?: ServerVersionContext
  canonicalPath?: string
  sourceUrl?: string
}

/** What `DocsLayout` shows around a page, as plain data from the page's `load`. */
export async function layoutContext(input: LayoutInput) {
  const { title, description, lang, server, canonicalPath } = input
  const pathname = input.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/'
  const documentTitle = pageTitle(title, pathname === `/${lang}`)
  const canonicalUrl = new URL(canonicalPath ?? pathname, siteUrl)
  const alternatePath =
    lang === 'en' ? pathname.replace(/^\/en/, '/ja') : pathname.replace(/^\/ja/, '/en')
  const versions = await loadServerVersions()
  const repositoryDocs = await loadRepositoryDocs()
  const serverEntry = server
    ? resolve('/[lang=lang]/server/[version=html]', { lang, version: server.routeVersion })
    : selectedServerUrl(versions, lang)
  const serverArtifact = server
    ? versions.versions.find(({ release }) => release.version === server.routeVersion)
    : undefined
  const sourcePage = (serverArtifact?.pages ?? repositoryDocs.pages).find(
    (page) => repositoryPagePath(page, lang, server?.routeVersion) === pathname,
  )
  const sourceFile = sourcePage ? localizedPage(sourcePage, lang).source.file : undefined
  const sourceRef = serverArtifact?.release.sourceCommit ?? repositoryDocs.sourceCommit
  const sourceUrl =
    input.sourceUrl ??
    (sourceFile
      ? `https://github.com/konoe-akitoshi/shumoku/blob/${sourceRef}/${sourceFile}`
      : undefined)
  const sections = docsSections(lang, serverEntry)
  const activeSection =
    sections.find(({ pathPrefixes }) =>
      pathPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)),
    ) ?? sections[0]
  return {
    lang,
    title: documentTitle,
    description,
    pathname,
    canonicalUrl: canonicalUrl.href,
    canonicalPath: canonicalUrl.pathname,
    alternatePath,
    alternateUrl: new URL(alternatePath, siteUrl).href,
    sourceUrl,
    server,
    navigation: docsNavigation(pathname, lang, repositoryDocs, serverArtifact),
    activeSection: activeSection
      ? { label: activeSection.label, href: activeSection.href }
      : undefined,
    sections: sections.map(({ label, href }) => ({
      label,
      href,
      current: href === activeSection?.href,
    })),
    versionPicker: server
      ? {
          label:
            server.routeVersion === 'next' ? 'Server · next' : `Server · ${server.productVersion}`,
          links: versions.versions.map((target) => ({
            label: target.release.version === 'next' ? 'next' : target.release.productVersion,
            href: serverArtifact
              ? correspondingServerPage(pathname, lang, serverArtifact, target)
              : `/${lang}/server/${target.release.version}`,
            current: target.release.version === server.routeVersion,
          })),
        }
      : undefined,
    policies: repositoryDocs.pages
      .filter(({ kind, publication }) => kind === 'policy' && publication !== 'private')
      .map((page) => ({
        href: repositoryPagePath(page, lang),
        label: localizedPage(page, lang).title,
      })),
  }
}

export type DocsLayoutData = Awaited<ReturnType<typeof layoutContext>>
