// Shared by release artifact generation and site rendering.
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'
import { Enum, Val } from 'valof'
import {
  type MissingRepositorySourceError,
  type RepositoryDocsModel,
  RepositoryPage,
} from '#lib/domain/repository.ts'
import {
  ArtifactNavigationItem,
  type ServerDocsArtifact,
  ServerGuideArtifact,
} from '#lib/domain/server-docs.ts'
import type { ServerVersion } from '#lib/domain/server-version.ts'
import { Lang } from '#lib/domain/site.ts'

const EDITOR_PAGES = [
  'editor-overview',
  'editor-projects',
  'editor-diagram',
  'editor-scene',
  'editor-connections',
  'editor-materials',
  'editor-bom',
]

const SERVER_REPOSITORY_PAGES = [
  'server-overview',
  'server-database',
  'server-authentication',
  'server-helm',
  'server-grafana',
  'server-zabbix',
  'server-topology-rendering',
]

const PROJECT_GROUPS = [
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

const NAVIGATED_REPOSITORY_PAGES = new Set([
  ...EDITOR_PAGES,
  'project-overview',
  'library-overview',
  'library-examples',
  'cli-overview',
  ...PROJECT_GROUPS.flatMap(({ ids }) => ids),
  ...SERVER_REPOSITORY_PAGES,
])

export class UnplacedRepositoryPageError extends ErrorFactory({
  name: 'UnplacedRepositoryPageError',
  message: ({ pageId }) =>
    `Public repository page ${pageId} has no navigation placement; add it to navigation.ts or mark it unlisted`,
  fields: ErrorFactory.fields<{ pageId: string }>(),
}) {}

export type DocsNavigationLink = Val<'DocsNavigationLink', { label: string; href: string }>
export const DocsNavigationLink = Val.companion<DocsNavigationLink>()
  .implCreate((label: string, href: string) => ({
    label,
    href,
  }))
  .build()

/** A standalone page or a labeled collection of pages, in reading order. */
export type DocsNavigationItem = Enum<
  'DocsNavigationItem',
  {
    Link: { href: string }
    Group: { links: DocsNavigationLink[] }
  },
  { label: string }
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
      DocsNavigationItem.Link.create({ label, href }),
    group: (label: string, links: readonly DocsNavigationLink[]): DocsNavigationItem =>
      DocsNavigationItem.Group.create({ label, links: [...links] }),
    fromArtifactItem: (item: ArtifactNavigationItem): DocsNavigationItem =>
      ArtifactNavigationItem.match(item, {
        Link: ({ label, href }) =>
          DocsNavigationItem.Link.create({
            label,
            href,
          }),
        Group: ({ label, links }) =>
          DocsNavigationItem.Group.create({
            label,
            links: links.map(({ label: linkLabel, href }) =>
              DocsNavigationLink.create(linkLabel, href),
            ),
          }),
      }),
    /** The sidebar of the section `pathname` belongs to. */
    forPath: (
      pathname: string,
      lang: Lang,
      repository: RepositoryDocsModel,
      serverArtifact: ServerDocsArtifact | undefined,
    ): Result.Result<
      DocsNavigationItem[],
      UnplacedRepositoryPageError | MissingRepositorySourceError
    > => {
      const unplaced = repository.pages.find(
        ({ id, publication }) => publication === 'public' && !NAVIGATED_REPOSITORY_PAGES.has(id),
      )
      if (unplaced) return Result.fail(new UnplacedRepositoryPageError({ pageId: unplaced.id }))

      if (pathname.startsWith(`/${lang}/editor`)) return editorItems(repository, lang)
      if (pathname.startsWith(`/${lang}/library`)) return libraryItems(repository, lang)
      if (pathname.startsWith(`/${lang}/cli`)) return Result.succeed(cliItems(lang))
      if (pathname.startsWith(`/${lang}/server`) && serverArtifact) {
        return serverArtifact.navigation
          ? Result.succeed(
              Lang.pick(lang, serverArtifact.navigation).map(DocsNavigationItem.fromArtifactItem),
            )
          : DocsNavigationItem.forServer(serverArtifact.release.version, lang, serverArtifact)
      }

      return overviewItems(repository, lang)
    },
    /** The sidebar of a Server version, made from its guides and pages. */
    forServer: (
      version: ServerVersion,
      lang: Lang,
      { guides, pages }: Pick<ServerDocsArtifact, 'guides' | 'pages'>,
    ): Result.Result<DocsNavigationItem[], MissingRepositorySourceError> => {
      const text = labels(lang)
      const base = `/${lang}/server/${version}`
      const guideLinks = (ids: readonly string[]) =>
        ids.flatMap((id) =>
          guides
            .filter((guide) => guide.id === id && guide.locale === lang)
            .map((guide) =>
              DocsNavigationLink.create(
                guide.title,
                `${base}/guides/${ServerGuideArtifact.routeSlug(guide)}`,
              ),
            ),
        )

      return pipe(
        Result.sequence({
          install: repositoryLinks(pages, ['server-helm'], lang, version),
          integrations: repositoryLinks(pages, ['server-grafana', 'server-zabbix'], lang, version),
          reference: repositoryLinks(
            pages,
            ['server-authentication', 'server-database', 'server-topology-rendering'],
            lang,
            version,
          ),
        }),
        Result.map(({ install, integrations, reference }) => [
          DocsNavigationItem.link(lang === 'ja' ? 'Serverの概要' : 'Server overview', base),
          DocsNavigationItem.group(text.install, [
            ...guideLinks(['server.installation']),
            ...install,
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
            ...integrations,
            ...guideLinks(['server.api-access']),
          ]),
          DocsNavigationItem.group(text.reference, [
            DocsNavigationLink.create('Server API', `${base}/api`),
            DocsNavigationLink.create('Data sources', `${base}/plugins`),
            ...reference,
          ]),
        ]),
      )
    },
  }))
  .build()

export type DocsSection = Val<
  'DocsSection',
  {
    id: 'overview' | 'library' | 'cli' | 'server' | 'editor'
    label: string
    href: string
    pathPrefixes: string[]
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
      id,
      label,
      href,
      pathPrefixes: [...pathPrefixes],
    }),
  )
  .implAssoc(() => ({
    all: (lang: Lang, serverEntry: string): DocsSection[] => {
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

function editorItems(
  repository: RepositoryDocsModel,
  lang: Lang,
): Result.Result<DocsNavigationItem[], MissingRepositorySourceError> {
  return pipe(
    repositoryLinks(repository.pages, EDITOR_PAGES, lang),
    Result.map((links) => links.map(({ label, href }) => DocsNavigationItem.link(label, href))),
  )
}

function libraryItems(
  repository: RepositoryDocsModel,
  lang: Lang,
): Result.Result<DocsNavigationItem[], MissingRepositorySourceError> {
  const text = labels(lang)

  return pipe(
    repositoryLinks(repository.pages, ['library-examples'], lang),
    Result.map((examples) => [
      DocsNavigationItem.link(text.library, `/${lang}/library`),
      DocsNavigationItem.link('Topology YAML', `/${lang}/library/yaml`),
      ...examples.map(({ label, href }) => DocsNavigationItem.link(label, href)),
      DocsNavigationItem.group(text.reference, [
        DocsNavigationLink.create('TypeScript API', `/${lang}/library/api`),
      ]),
    ]),
  )
}

function cliItems(lang: Lang) {
  return [
    DocsNavigationItem.link('Shumoku CLI', `/${lang}/cli`),
    DocsNavigationItem.link(
      lang === 'en' ? 'Command reference' : 'コマンドリファレンス',
      `/${lang}/cli/commands/render`,
    ),
  ]
}

function overviewItems(
  repository: RepositoryDocsModel,
  lang: Lang,
): Result.Result<DocsNavigationItem[], MissingRepositorySourceError> {
  return pipe(
    Result.sequence({
      overview: repositoryLinks(repository.pages, ['project-overview'], lang),
      groups: Result.sequence(PROJECT_GROUPS, ({ label, ids }) =>
        pipe(
          repositoryLinks(repository.pages, ids, lang),
          Result.map((links) => DocsNavigationItem.group(Lang.pick(lang, label), links)),
        ),
      ),
    }),
    Result.map(({ overview, groups }) => [
      DocsNavigationItem.link(lang === 'ja' ? 'Docsホーム' : 'Docs home', `/${lang}`),
      ...overview.map(({ href }) =>
        DocsNavigationItem.link(lang === 'ja' ? 'Shumokuとは' : 'What is Shumoku?', href),
      ),
      DocsNavigationItem.link(
        lang === 'ja' ? 'クイックスタート' : 'Quick start',
        `/${lang}/getting-started`,
      ),
      ...groups,
    ]),
  )
}

/** Links to the public pages among `ids`, in that order. */
function repositoryLinks(
  pages: readonly RepositoryPage[],
  ids: readonly string[],
  lang: Lang,
  serverVersion?: ServerVersion,
): Result.Result<DocsNavigationLink[], MissingRepositorySourceError> {
  return Result.sequence(
    ids.flatMap((id) => pages.filter((page) => page.id === id && page.publication === 'public')),
    (page) =>
      pipe(
        RepositoryPage.localized(page, lang),
        Result.map(({ title }) =>
          DocsNavigationLink.create(title, RepositoryPage.path(page, lang, serverVersion)),
        ),
      ),
  )
}

function labels(lang: Lang) {
  return lang === 'en'
    ? {
        library: 'Library',
        reference: 'Reference',
        cli: 'CLI',
        server: 'Server',
        install: 'Install & operate',
        use: 'Use the Server',
        integrations: 'Integrations',
      }
    : {
        library: 'ライブラリ',
        reference: 'リファレンス',
        cli: 'CLI',
        server: 'Server',
        install: '導入と運用',
        use: 'Serverを使う',
        integrations: '連携',
      }
}
