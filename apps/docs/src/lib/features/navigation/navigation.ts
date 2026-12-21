// Shared by release artifact generation and site rendering.
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'
import { Enum, Val } from 'valof'
import {
  type MissingRepositorySourceError,
  RepositoryDocsModel,
  RepositoryPage,
} from '#lib/domain/repository.js'
import {
  ArtifactNavigationItem,
  ServerDocsArtifact,
  ServerGuideArtifact,
} from '#lib/domain/server-docs.js'

export class UnplacedRepositoryPageError extends ErrorFactory({
  name: 'UnplacedRepositoryPageError',
  message: ({ pageId }) =>
    `Public repository page ${pageId} has no navigation placement; add it to navigation.ts or mark it unlisted`,
  fields: ErrorFactory.fields<{ pageId: string }>(),
}) {}

export type NavLabel = Val<'NavLabel', string>
export const NavLabel = Val.companion<NavLabel>().build()

export type NavHref = Val<'NavHref', string>
export const NavHref = Val.companion<NavHref>().build()

export type DocsSectionId = Val<
  'DocsSectionId',
  'overview' | 'library' | 'cli' | 'server' | 'editor'
>
export const DocsSectionId = Val.companion<DocsSectionId>().build()

export type PathPrefix = Val<'PathPrefix', string>
export const PathPrefix = Val.companion<PathPrefix>().build()

export type DocsNavigationLink = Val<'DocsNavigationLink', { label: NavLabel; href: NavHref }>
export const DocsNavigationLink = Val.companion<DocsNavigationLink>()
  .implCreate((label: string, href: string) => ({
    label: NavLabel.seal(label),
    href: NavHref.seal(href),
  }))
  .build()

/** A standalone page or a labeled collection of pages, in reading order. */
export type DocsNavigationItem = Enum<
  'DocsNavigationItem',
  {
    Link: { href: NavHref }
    Group: { links: DocsNavigationLink[] }
  },
  { label: NavLabel }
>
export const DocsNavigationItem = Enum.companion<DocsNavigationItem>()
  .impl(() => ({
    links: (item): readonly DocsNavigationLink[] =>
      DocsNavigationItem.match(item, {
        Link: ({ label, href }) => [DocsNavigationLink.seal({ label, href })],
        Group: ({ links }) => links,
      }),
    toArtifactItem: (
      item,
    ):
      | { label: string; href: string }
      | { label: string; links: Array<{ label: string; href: string }> } =>
      DocsNavigationItem.match(item, {
        Link: ({ label, href }) => ({ label, href }),
        Group: ({ label, links }) => ({
          label,
          links: links.map(({ label: linkLabel, href }) => ({ label: linkLabel, href })),
        }),
      }),
  }))
  .implAssoc(() => ({
    link: (label: string, href: string): DocsNavigationItem =>
      DocsNavigationItem.Link.create({ label: NavLabel.seal(label), href: NavHref.seal(href) }),
    group: (label: string, links: readonly DocsNavigationLink[]): DocsNavigationItem =>
      DocsNavigationItem.Group.create({ label: NavLabel.seal(label), links: [...links] }),
    fromArtifactItem: (item: ArtifactNavigationItem): DocsNavigationItem =>
      ArtifactNavigationItem.match(item, {
        Link: ({ label, href }) =>
          DocsNavigationItem.Link.create({
            label: NavLabel.seal(label),
            href: NavHref.seal(href),
          }),
        Group: ({ label, links }) =>
          DocsNavigationItem.Group.create({
            label: NavLabel.seal(label),
            links: links.map(({ label: linkLabel, href }) =>
              DocsNavigationLink.create(linkLabel, href),
            ),
          }),
      }),
    /** The sidebar of the section `pathname` belongs to. */
    forPath: (
      pathname: string,
      lang: 'en' | 'ja',
      repository: RepositoryDocsModel,
      serverArtifact: ServerDocsArtifact | undefined,
    ): Result.Result<
      DocsNavigationItem[],
      UnplacedRepositoryPageError | MissingRepositorySourceError
    > => {
      for (const page of repository.pages) {
        if (page.publication === 'public' && !navigatedRepositoryPages.has(page.id)) {
          return Result.fail(new UnplacedRepositoryPageError({ pageId: page.id }))
        }
      }

      const text = labels(lang)
      if (pathname.startsWith(`/${lang}/editor`)) {
        return pipe(
          repositoryLinks(repository, editorPages, lang),
          Result.map((links) =>
            links.map((link) => DocsNavigationItem.link(link.label, link.href)),
          ),
        )
      }

      if (pathname.startsWith(`/${lang}/library`)) {
        return pipe(
          repositoryLinks(repository, ['library-examples'], lang),
          Result.map((exampleLinks) => [
            DocsNavigationItem.link(text.library, `/${lang}/library`),
            DocsNavigationItem.link('Topology YAML', `/${lang}/library/yaml`),
            ...exampleLinks.map((link) => DocsNavigationItem.link(link.label, link.href)),
            DocsNavigationItem.group(text.reference, [
              DocsNavigationLink.create('TypeScript API', `/${lang}/library/api`),
            ]),
          ]),
        )
      }

      if (pathname.startsWith(`/${lang}/cli`)) {
        return Result.succeed([
          DocsNavigationItem.link('Shumoku CLI', `/${lang}/cli`),
          DocsNavigationItem.link(
            lang === 'en' ? 'Command reference' : 'コマンドリファレンス',
            `/${lang}/cli/commands/render`,
          ),
        ])
      }

      if (pathname.startsWith(`/${lang}/server`) && serverArtifact) {
        if (serverArtifact.navigation) {
          return Result.succeed(
            serverArtifact.navigation[lang].map(DocsNavigationItem.fromArtifactItem),
          )
        }

        const base = `/${lang}/server/${serverArtifact.release.version}`
        const versionedRepository = RepositoryDocsModel.seal({
          sourceCommit: repository.sourceCommit,
          pages: [
            ...repository.pages.filter(({ owner }) => owner !== 'server'),
            ...serverArtifact.pages,
          ],
        })
        const guides = ServerDocsArtifact.localizedGuides(serverArtifact, lang)
        const guideLinks = (ids: string[]) =>
          ids.flatMap((id) => {
            const guide = guides.find((candidate) => candidate.id === id)
            return guide
              ? [
                  DocsNavigationLink.create(
                    guide.title,
                    `${base}/guides/${ServerGuideArtifact.routeSlug(guide)}`,
                  ),
                ]
              : []
          })

        const installRepoLinks = repositoryLinks(
          versionedRepository,
          ['server-helm'],
          lang,
          serverArtifact.release.version,
        )
        if (Result.isFailure(installRepoLinks)) return installRepoLinks

        const integrationRepoLinks = repositoryLinks(
          versionedRepository,
          ['server-grafana', 'server-zabbix'],
          lang,
          serverArtifact.release.version,
        )
        if (Result.isFailure(integrationRepoLinks)) return integrationRepoLinks

        const referenceRepoLinks = repositoryLinks(
          versionedRepository,
          ['server-authentication', 'server-database', 'server-topology-rendering'],
          lang,
          serverArtifact.release.version,
        )
        if (Result.isFailure(referenceRepoLinks)) return referenceRepoLinks

        return Result.succeed([
          DocsNavigationItem.link(lang === 'ja' ? 'Serverの概要' : 'Server overview', base),
          DocsNavigationItem.group(text.install, [
            ...guideLinks(['server.installation']),
            ...installRepoLinks.value,
          ]),
          DocsNavigationItem.group(
            text.use,
            guideLinks([
              'server.topologies.create',
              'server.datasources.create',
              'server.dashboards.create',
            ]),
          ),
          DocsNavigationItem.group(text.integrations, [
            ...integrationRepoLinks.value,
            ...guideLinks(['server.api-access']),
          ]),
          DocsNavigationItem.group(text.reference, [
            DocsNavigationLink.create('Server API', `${base}/api`),
            DocsNavigationLink.create('Data sources', `${base}/plugins`),
            ...referenceRepoLinks.value,
          ]),
        ])
      }

      const overviewLinks = repositoryLinks(repository, ['project-overview'], lang)
      if (Result.isFailure(overviewLinks)) return overviewLinks

      const groupedLinks = Result.sequence(projectGroups, (group) =>
        pipe(
          repositoryLinks(repository, group.ids, lang),
          Result.map((links) => DocsNavigationItem.group(group.label[lang], links)),
        ),
      )
      if (Result.isFailure(groupedLinks)) return groupedLinks

      return Result.succeed([
        DocsNavigationItem.link(lang === 'ja' ? 'Docsホーム' : 'Docs home', `/${lang}`),
        ...overviewLinks.value.map((link) =>
          DocsNavigationItem.link(lang === 'ja' ? 'Shumokuとは' : 'What is Shumoku?', link.href),
        ),
        DocsNavigationItem.link(
          lang === 'ja' ? 'クイックスタート' : 'Quick start',
          `/${lang}/getting-started`,
        ),
        ...groupedLinks.value,
      ])
    },
  }))
  .build()

export type DocsSection = Val<
  'DocsSection',
  {
    id: DocsSectionId
    label: NavLabel
    href: NavHref
    pathPrefixes: PathPrefix[]
  }
>
export const DocsSection = Val.companion<DocsSection>()
  .implCreate(
    (
      id: 'overview' | 'library' | 'cli' | 'server' | 'editor',
      label: string,
      href: string,
      pathPrefixes: readonly string[],
    ) => ({
      id: DocsSectionId.seal(id),
      label: NavLabel.seal(label),
      href: NavHref.seal(href),
      pathPrefixes: pathPrefixes.map((prefix) => PathPrefix.seal(prefix)),
    }),
  )
  .implAssoc(() => ({
    all: (lang: 'en' | 'ja', serverEntry: string): DocsSection[] => {
      const text = labels(lang)
      return [
        DocsSection.create(
          'overview',
          lang === 'en' ? 'Start here' : 'はじめに',
          `/${lang}/overview`,
          [
            `/${lang}/overview`,
            `/${lang}/getting-started`,
            `/${lang}/about`,
            `/${lang}/developers`,
            `/${lang}/community`,
            `/${lang}/project`,
          ],
        ),
        DocsSection.create('library', text.library, `/${lang}/library`, [`/${lang}/library`]),
        DocsSection.create('editor', 'Editor', `/${lang}/editor`, [`/${lang}/editor`]),
        DocsSection.create('cli', text.cli, `/${lang}/cli`, [`/${lang}/cli`]),
        DocsSection.create('server', text.server, serverEntry, [`/${lang}/server`]),
      ]
    },
  }))
  .impl(() => ({
    matchesPath: (section, pathname: string) =>
      section.pathPrefixes.some(
        (prefix) => pathname === String(prefix) || pathname.startsWith(`${prefix}/`),
      ),
  }))
  .build()

const editorPages = [
  'editor-overview',
  'editor-projects',
  'editor-diagram',
  'editor-scene',
  'editor-connections',
  'editor-materials',
  'editor-bom',
]

const serverRepositoryPages = [
  'server-overview',
  'server-database',
  'server-authentication',
  'server-helm',
  'server-grafana',
  'server-zabbix',
  'server-topology-rendering',
]

const projectGroups = [
  {
    label: { en: 'About', ja: 'Shumokuについて' },
    ids: ['project-philosophy', 'project-origin'],
  },
  {
    label: { en: 'Developers', ja: '開発者向け' },
    ids: ['project-architecture', 'project-plugin-authoring'],
  },
  {
    label: { en: 'Community', ja: 'コミュニティ' },
    ids: ['project-contributing', 'project-support', 'project-commercial-support'],
  },
]

const navigatedRepositoryPages = new Set([
  ...editorPages,
  'project-overview',
  'library-overview',
  'library-examples',
  'cli-overview',
  ...projectGroups.flatMap(({ ids }) => ids),
  ...serverRepositoryPages,
])

function repositoryLinks(
  model: RepositoryDocsModel,
  ids: string[],
  lang: 'en' | 'ja',
  serverVersion?: string,
): Result.Result<DocsNavigationLink[], MissingRepositorySourceError> {
  const links: DocsNavigationLink[] = []
  for (const id of ids) {
    const page = model.pages.find((candidate) => candidate.id === id)
    if (!page || page.publication !== 'public') continue

    const localized = RepositoryPage.localized(page, lang)
    if (Result.isFailure(localized)) return localized

    links.push(
      DocsNavigationLink.create(
        localized.value.title,
        RepositoryPage.path(page, lang, serverVersion),
      ),
    )
  }

  return Result.succeed(links)
}

function labels(lang: 'en' | 'ja') {
  return lang === 'en'
    ? {
        start: 'Start here',
        library: 'Library',
        reference: 'Reference',
        cli: 'CLI',
        server: 'Server',
        install: 'Install & operate',
        use: 'Use the Server',
        integrations: 'Integrations',
      }
    : {
        start: 'はじめに',
        library: 'ライブラリ',
        reference: 'リファレンス',
        cli: 'CLI',
        server: 'Server',
        install: '導入と運用',
        use: 'Serverを使う',
        integrations: '連携',
      }
}
