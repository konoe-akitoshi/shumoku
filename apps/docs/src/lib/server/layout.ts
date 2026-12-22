import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { RepositoryPage } from '#lib/domain/repository.ts'
import { ServerDocsArtifact, ServerVersionsModel } from '#lib/domain/server-docs.ts'
import { ServerVersion } from '#lib/domain/server-version.ts'
import { DocumentTitle, Lang, repositoryFileUrl, SiteUrl } from '#lib/domain/site.ts'
import {
  DocsNavigationItem,
  DocsNavigationLink,
  DocsSection,
} from '#lib/features/navigation/navigation.ts'
import { repositoryDocs, serverVersions } from '#lib/server/content.ts'
import { DocsPath } from '#lib/server/docs-path.ts'
import type { DocsServerMeta } from '#lib/server/server-meta.ts'

const LANG_PREFIX = new RegExp(`^/(${Lang.all().join('|')})(?=/|$)`)

export type LayoutSectionLink = Val<
  'LayoutSectionLink',
  {
    label: string
    href: string
    current: boolean
  }
>
export const LayoutSectionLink = Val.companion<LayoutSectionLink>().build()

export type VersionPicker = Val<
  'VersionPicker',
  {
    label: string
    links: LayoutSectionLink[]
  }
>
export const VersionPicker = Val.companion<VersionPicker>().build()

export type DocsLayoutData = Val<
  'DocsLayoutData',
  {
    lang: Lang
    title: DocumentTitle
    description: string
    pathname: DocsPath
    canonicalUrl: string
    alternatePath: DocsPath
    alternateUrl: string
    sourceUrl: string | undefined
    server: DocsServerMeta | undefined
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
      server?: DocsServerMeta
      sourceUrl?: string
    }): DocsLayoutData => {
      const { title, description, lang, server } = input
      const pathname = Result.unwrap(DocsPath.seal(input.pathname))
      const alternatePath = Result.unwrap(
        DocsPath.seal(pathname.replace(LANG_PREFIX, `/${Lang.alternate(lang)}`)),
      )
      const serverArtifact = server
        ? ServerVersionsModel.find(serverVersions, server.version)
        : undefined
      const serverEntry = server
        ? resolve('/[lang=lang]/server/[version=html]', { lang, version: server.version })
        : Result.unwrap(DocsPath.selectedServer(serverVersions, lang))
      const sections = DocsSection.all(lang, serverEntry)
      const activeSection =
        sections.find((section) => DocsSection.matchesPath(section, pathname)) ?? sections[0]

      return seal({
        lang,
        title: DocumentTitle.forPage(title, pathname === `/${lang}`),
        description,
        pathname,
        canonicalUrl: SiteUrl.resolve(SiteUrl.docs(), pathname),
        alternatePath,
        alternateUrl: SiteUrl.resolve(SiteUrl.docs(), alternatePath),
        sourceUrl: input.sourceUrl ?? repositorySourceUrl(pathname, lang, serverArtifact),
        server,
        navigation: Result.unwrap(
          DocsNavigationItem.forPath(pathname, lang, repositoryDocs, serverArtifact),
        ),
        activeSection: activeSection
          ? DocsNavigationLink.create(activeSection.label, activeSection.href)
          : undefined,
        sections: sections.map(({ label, href }) =>
          LayoutSectionLink.seal({ label, href, current: href === activeSection?.href }),
        ),
        versionPicker: server ? versionPicker(server, serverArtifact, lang, pathname) : undefined,
        policies: policyLinks(lang),
      })
    },
  }))
  .build()

/** The GitHub page of the repository Markdown served at `pathname`, if one is. */
function repositorySourceUrl(
  pathname: DocsPath,
  lang: Lang,
  serverArtifact: ServerDocsArtifact | undefined,
): string | undefined {
  const version = serverArtifact?.release.version
  const page = (serverArtifact?.pages ?? repositoryDocs.pages).find(
    (candidate) => RepositoryPage.path(candidate, lang, version) === pathname,
  )
  if (!page) return undefined

  return repositoryFileUrl(
    serverArtifact?.release.sourceCommit ?? repositoryDocs.sourceCommit,
    Result.unwrap(RepositoryPage.localized(page, lang)).source.file,
  )
}

function versionPicker(
  server: DocsServerMeta,
  serverArtifact: ServerDocsArtifact | undefined,
  lang: Lang,
  pathname: DocsPath,
): VersionPicker {
  return VersionPicker.seal({
    label: ServerVersion.isNext(server.version)
      ? 'Server · next'
      : `Server · ${server.productVersion}`,
    links: serverVersions.versions.map((target) =>
      LayoutSectionLink.seal({
        label: ServerVersion.isNext(target.release.version)
          ? 'next'
          : target.release.productVersion,
        href: serverArtifact
          ? ServerDocsArtifact.correspondingPath(serverArtifact, target, lang, pathname)
          : `/${lang}/server/${target.release.version}`,
        current: target.release.version === server.version,
      }),
    ),
  })
}

function policyLinks(lang: Lang): DocsNavigationLink[] {
  return Result.unwrap(
    Result.sequence(
      repositoryDocs.pages.filter(
        (page) => page.kind === 'policy' && !RepositoryPage.isPrivate(page),
      ),
      (page) =>
        pipe(
          RepositoryPage.localized(page, lang),
          Result.map((localized) =>
            DocsNavigationLink.create(localized.title, RepositoryPage.path(page, lang, undefined)),
          ),
        ),
    ),
  )
}
