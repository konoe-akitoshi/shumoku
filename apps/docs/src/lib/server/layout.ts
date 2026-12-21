import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { RepositoryPage } from '#lib/domain/repository.js'
import { ServerDocsArtifact, ServerVersionsModel } from '#lib/domain/server-docs.js'
import { DocumentTitle, Lang, siteUrl, SiteUrl } from '#lib/domain/site.js'
import {
  DocsNavigationItem,
  DocsNavigationLink,
  DocsSection,
  NavHref,
  NavLabel,
} from '#lib/features/navigation/navigation.js'
import { type ServerVersionContext } from '#lib/features/versioning/server-version.js'
import { repositoryDocs, serverVersions } from '#lib/server/content.js'
import { DocumentDescription } from '#lib/server/docs.js'
import { DocsPath } from '#lib/server/page-source.js'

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
export const DocsLayoutData = Val.companion<DocsLayoutData>()
  .implAssoc(({ seal }) => ({
    /** What `[lang=lang]/+layout.svelte` shows around a page, as plain data from the page's `load`. */
    forPage: (input: {
      title: string
      description: string
      lang: Lang
      pathname: string
      server?: ServerVersionContext
      canonicalPath?: string
      sourceUrl?: string
    }): DocsLayoutData => {
      const { title, description, lang, server, canonicalPath } = input
      const pathname = Result.unwrap(DocsPath.seal(input.pathname))
      const documentTitle = DocumentTitle.forPage(title, pathname === `/${lang}`)
      const resolvedCanonicalPath = Result.unwrap(DocsPath.seal(canonicalPath ?? pathname))
      const alternatePath = Result.unwrap(
        DocsPath.seal(pathname.replace(/^\/(en|ja)(?=\/|$)/, `/${Lang.alternate(lang)}`)),
      )
      const serverEntry = server
        ? resolve('/[lang=lang]/server/[version=html]', { lang, version: server.routeVersion })
        : Result.unwrap(DocsPath.selectedServer(serverVersions, lang))
      const serverArtifact = server
        ? ServerVersionsModel.find(serverVersions, server.routeVersion)
        : undefined
      const sourcePage = (serverArtifact?.pages ?? repositoryDocs.pages).find(
        (page) => RepositoryPage.path(page, lang, server?.routeVersion) === pathname,
      )
      const sourceFile = sourcePage
        ? Result.unwrap(RepositoryPage.localized(sourcePage, lang)).source.file
        : undefined
      const sourceRef = serverArtifact?.release.sourceCommit ?? repositoryDocs.sourceCommit
      const sourceUrl =
        input.sourceUrl ??
        (sourceFile
          ? `https://github.com/konoe-akitoshi/shumoku/blob/${sourceRef}/${sourceFile}`
          : undefined)
      const sections = DocsSection.all(lang, serverEntry)
      const activeSection =
        sections.find((section) => DocsSection.matchesPath(section, pathname)) ?? sections[0]
      const navigation = Result.unwrap(
        DocsNavigationItem.forPath(pathname, lang, repositoryDocs, serverArtifact),
      )
      const policies = Result.unwrap(
        Result.sequence(
          repositoryDocs.pages.filter(
            ({ kind, publication }) => kind === 'policy' && publication !== 'private',
          ),
          (page) =>
            pipe(
              RepositoryPage.localized(page, lang),
              Result.map((localized) =>
                DocsNavigationLink.create(
                  localized.title,
                  RepositoryPage.path(page, lang, undefined),
                ),
              ),
            ),
        ),
      )

      return seal({
        lang,
        title: documentTitle,
        description: DocumentDescription.seal(description),
        pathname,
        canonicalUrl: AbsoluteUrl.seal(SiteUrl.resolve(siteUrl, resolvedCanonicalPath)),
        canonicalPath: resolvedCanonicalPath,
        alternatePath,
        alternateUrl: AbsoluteUrl.seal(SiteUrl.resolve(siteUrl, alternatePath)),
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
                server.routeVersion === 'next'
                  ? 'Server · next'
                  : `Server · ${server.productVersion}`,
              ),
              links: serverVersions.versions.map((target) =>
                LayoutSectionLink.seal({
                  label: NavLabel.seal(
                    target.release.version === 'next' ? 'next' : target.release.productVersion,
                  ),
                  href: NavHref.seal(
                    serverArtifact
                      ? ServerDocsArtifact.correspondingPath(serverArtifact, target, lang, pathname)
                      : `/${lang}/server/${target.release.version}`,
                  ),
                  current: NavCurrentFlag.seal(target.release.version === server.routeVersion),
                }),
              ),
            })
          : undefined,
        policies,
      })
    },
  }))
  .build()
