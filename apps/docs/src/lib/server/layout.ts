import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { type DocumentTitle, Lang, pageTitle } from '#lib/domain/site.js'
import { localizedPage, repositoryPagePath } from '#lib/features/article/article.js'
import {
  type DocsNavigationItem,
  DocsNavigationLink,
  docsNavigation,
  DocsSection,
  docsSections,
  NavHref,
  NavLabel,
} from '#lib/features/navigation/navigation.js'
import {
  correspondingServerPage,
  type ServerVersionContext,
} from '#lib/features/versioning/server-version.js'
import { DocumentDescription } from '#lib/server/docs.js'
import { docsModels } from '#lib/server/instances.js'
import { DocsPath, selectedServerUrl } from '#lib/server/page-source.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'

export type AbsoluteUrl = Val<'AbsoluteUrl', string>
export const AbsoluteUrl = Val.companion<AbsoluteUrl>().build()

export type NavCurrentFlag = Val<'NavCurrentFlag', boolean>
export const NavCurrentFlag = Val.companion<NavCurrentFlag>().build()

export type LayoutSectionLink = Val<
  'LayoutSectionLink',
  {
    label: NavLabel
    href: NavHref
    current: NavCurrentFlag
  }
>
export const LayoutSectionLink = Val.companion<LayoutSectionLink>().build()

export type VersionPicker = Val<
  'VersionPicker',
  {
    label: NavLabel
    links: LayoutSectionLink[]
  }
>
export const VersionPicker = Val.companion<VersionPicker>().build()

export type DocsLayoutData = Val<
  'DocsLayoutData',
  {
    lang: Lang
    title: DocumentTitle
    description: DocumentDescription
    pathname: DocsPath
    canonicalUrl: AbsoluteUrl
    canonicalPath: DocsPath
    alternatePath: DocsPath
    alternateUrl: AbsoluteUrl
    sourceUrl: AbsoluteUrl | undefined
    server: ServerVersionContext | undefined
    navigation: DocsNavigationItem[]
    activeSection: DocsNavigationLink | undefined
    sections: LayoutSectionLink[]
    versionPicker: VersionPicker | undefined
    policies: DocsNavigationLink[]
  }
>
export const DocsLayoutData = Val.companion<DocsLayoutData>().build()

/** What `[lang=lang]/+layout.svelte` shows around a page, as plain data from the page's `load`. */
export async function layoutContext(input: {
  title: string
  description: string
  lang: Lang
  pathname: string
  server?: ServerVersionContext
  canonicalPath?: string
  sourceUrl?: string
}): Promise<DocsLayoutData> {
  const { title, description, lang, server, canonicalPath } = input
  const pathname = unwrapResult(DocsPath.seal(input.pathname))
  const documentTitle = pageTitle(title, pathname === `/${lang}`)
  const resolvedCanonicalPath = unwrapResult(DocsPath.seal(canonicalPath ?? pathname))
  const alternatePath = unwrapResult(
    DocsPath.seal(pathname.replace(/^\/(en|ja)(?=\/|$)/, `/${Lang.alternate(lang)}`)),
  )
  const versions = unwrapResult(await docsModels.loadServerVersions())
  const repositoryDocs = unwrapResult(await docsModels.loadRepositoryDocs())
  const serverEntry = server
    ? resolve('/[lang=lang]/server/[version=html]', { lang, version: server.routeVersion })
    : unwrapResult(selectedServerUrl(versions, lang))
  const serverArtifact = server
    ? versions.versions.find(({ release }) => release.version === server.routeVersion)
    : undefined
  const sourcePage = (serverArtifact?.pages ?? repositoryDocs.pages).find(
    (page) => repositoryPagePath(page, lang, server?.routeVersion) === pathname,
  )
  const sourceFile = sourcePage
    ? unwrapResult(localizedPage(sourcePage, lang)).source.file
    : undefined
  const sourceRef = serverArtifact?.release.sourceCommit ?? repositoryDocs.sourceCommit
  const sourceUrl =
    input.sourceUrl ??
    (sourceFile
      ? `https://github.com/konoe-akitoshi/shumoku/blob/${sourceRef}/${sourceFile}`
      : undefined)
  const sections = docsSections(lang, serverEntry)
  const activeSection =
    sections.find((section) => DocsSection.matchesPath(section, pathname)) ?? sections[0]
  const navigation = unwrapResult(docsNavigation(pathname, lang, repositoryDocs, serverArtifact))
  const policies = unwrapResult(
    Result.sequence(
      repositoryDocs.pages
        .filter(({ kind, publication }) => kind === 'policy' && publication !== 'private')
        .map((page) =>
          pipe(
            localizedPage(page, lang),
            Result.map((localized) =>
              DocsNavigationLink.create(localized.title, repositoryPagePath(page, lang)),
            ),
          ),
        ),
    ),
  )

  return DocsLayoutData.seal({
    lang,
    title: documentTitle,
    description: DocumentDescription.seal(description),
    pathname,
    canonicalUrl: AbsoluteUrl.seal(DocsPath.absoluteUrl(resolvedCanonicalPath)),
    canonicalPath: resolvedCanonicalPath,
    alternatePath,
    alternateUrl: AbsoluteUrl.seal(DocsPath.absoluteUrl(alternatePath)),
    sourceUrl: sourceUrl ? AbsoluteUrl.seal(sourceUrl) : undefined,
    server,
    navigation,
    activeSection: activeSection
      ? DocsNavigationLink.create(activeSection.label, activeSection.href)
      : undefined,
    sections: sections.map(({ label, href }) =>
      LayoutSectionLink.seal({
        label,
        href,
        current: NavCurrentFlag.seal(href === activeSection?.href),
      }),
    ),
    versionPicker: server
      ? VersionPicker.seal({
          label: NavLabel.seal(
            server.routeVersion === 'next' ? 'Server · next' : `Server · ${server.productVersion}`,
          ),
          links: versions.versions.map((target) =>
            LayoutSectionLink.seal({
              label: NavLabel.seal(
                target.release.version === 'next' ? 'next' : target.release.productVersion,
              ),
              href: NavHref.seal(
                serverArtifact
                  ? correspondingServerPage(pathname, lang, serverArtifact, target)
                  : `/${lang}/server/${target.release.version}`,
              ),
              current: NavCurrentFlag.seal(target.release.version === server.routeVersion),
            }),
          ),
        })
      : undefined,
    policies,
  })
}
