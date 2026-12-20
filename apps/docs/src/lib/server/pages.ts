import { resolve } from '$app/paths'
import type { RouteParams } from '$app/types'
import MiniSearch from 'minisearch'
import type {
  ApiOperation,
  CliCommand,
  CliReferenceModel,
  PackageReferenceModel,
  PluginReference,
  ReferenceSymbol,
  RepositoryPage,
  ServerDocsArtifact,
  ServerDocsChannel,
  ServerGuideArtifact,
  ServerVersionsModel,
  YamlReferenceModel,
} from '#lib/docs-model.js'
import { absolutizeMarkdownLinks, markdownSearchSections } from '#lib/markdown.js'
import {
  cliCommandContent,
  cliOverviewText,
  coreIndexContent,
  coreIndexLabels,
  coreSymbolContent,
  fallbackNoteText,
  gettingStartedContent,
  gettingStartedText,
  homeContent,
  homeText,
  joinBlocks,
  joinText,
  libraryOverviewText,
  pluginDetailContent,
  pluginIndexContent,
  pluginIndexLabels,
  serverApiIndexContent,
  serverApiIndexLabels,
  serverApiOperationContent,
  serverEyebrow,
  serverOverviewText,
  versionNoticeText,
  yamlReferenceContent,
  yamlReferenceLabels,
} from '#lib/reference.js'
import { localizedPage, prepareRepositoryMarkdown } from '#lib/repository-docs.js'
import { indexOptions, type SearchDocument } from '#lib/search.js'
import {
  guideRouteSlug,
  localizedGuides,
  selectedServerArtifact,
  versionedGuideBody,
} from '#lib/server-version.js'
import { langs } from '#lib/server/docs.js'
import {
  loadCliReference,
  loadCoreReference,
  loadRepositoryDocs,
  loadServerVersions,
  loadYamlReference,
} from '#lib/server/model.js'
import { type Lang, siteName, siteUrl } from '#lib/site.js'
import retiredApi from '../../../retired-api-symbols.json' with { type: 'json' }

export type SearchScope = 'default' | 'archive' | 'prerelease'

export interface DocsServerMeta {
  version: string
  productVersion: string
  channel: ServerDocsChannel
}

interface DocsPageBase<R extends DocsRouteId, S> {
  routeId: R
  params: RouteParams<R>
  url: string
  lang: Lang
  /** Canonical title without the ` · Shumoku Docs` suffix (matches `.md` `# Title` and `llms.txt`). */
  title: string
  /** Page heading title used by search (`<h1>` text; differs from `title` only on the home page). */
  pageTitle: string
  description: string
  /** Scoped `llms.txt` bucket under `/${lang}/<llmsScope>/llms.txt`. */
  llmsScope: string
  searchable: boolean
  searchScope: SearchScope
  server?: DocsServerMeta
  sourceUrl?: string
  source: S
}

export type DocsPage =
  | DocsPageBase<'/[lang=lang]', { kind: 'home'; serverPath: string }>
  | DocsPageBase<'/[lang=lang]/getting-started', { kind: 'getting-started'; serverPath: string }>
  | DocsPageBase<
      '/[lang=lang]/[...document=html]',
      {
        kind: 'repository'
        page: RepositoryPage
        pages: RepositoryPage[]
        sourceRef: string
        fallbackNote: 'document' | 'english'
      }
    >
  | DocsPageBase<
      '/[lang=lang]/editor/[...document=html]',
      {
        kind: 'repository'
        page: RepositoryPage
        pages: RepositoryPage[]
        sourceRef: string
        fallbackNote: 'document' | 'english'
      }
    >
  | DocsPageBase<
      '/[lang=lang]/cli',
      {
        kind: 'cli-overview'
        page: RepositoryPage
        pages: RepositoryPage[]
        sourceRef: string
        cli: CliReferenceModel
      }
    >
  | DocsPageBase<
      '/[lang=lang]/cli/commands/[command=html]',
      { kind: 'cli-command'; cli: CliReferenceModel; command: CliCommand }
    >
  | DocsPageBase<
      '/[lang=lang]/library',
      {
        kind: 'library-overview'
        page: RepositoryPage
        pages: RepositoryPage[]
        sourceRef: string
        yamlSectionCount: number
        apiSymbolCount: number
      }
    >
  | DocsPageBase<
      '/[lang=lang]/library/[...document=html]',
      {
        kind: 'repository'
        page: RepositoryPage
        pages: RepositoryPage[]
        sourceRef: string
        fallbackNote: 'document' | 'english'
      }
    >
  | DocsPageBase<'/[lang=lang]/library/yaml', { kind: 'yaml-reference'; yaml: YamlReferenceModel }>
  | DocsPageBase<'/[lang=lang]/library/api', { kind: 'core-index'; core: PackageReferenceModel }>
  | DocsPageBase<
      '/[lang=lang]/library/api/[symbol=html]',
      { kind: 'core-symbol'; core: PackageReferenceModel; symbol: ReferenceSymbol }
    >
  | DocsPageBase<
      '/[lang=lang]/server/[version=html]',
      {
        kind: 'server-overview'
        artifact: ServerDocsArtifact
        overview: ServerGuideArtifact
        guides: ServerGuideArtifact[]
      }
    >
  | DocsPageBase<
      '/[lang=lang]/server/[version=html]/[...document=html]',
      {
        kind: 'repository'
        page: RepositoryPage
        pages: RepositoryPage[]
        sourceRef: string
        serverVersion: string
        fallbackNote: 'document' | 'english'
      }
    >
  | DocsPageBase<
      '/[lang=lang]/server/[version=html]/guides/[...slug=html]',
      { kind: 'server-guide'; artifact: ServerDocsArtifact; guide: ServerGuideArtifact }
    >
  | DocsPageBase<
      '/[lang=lang]/server/[version=html]/api',
      { kind: 'server-api-index'; artifact: ServerDocsArtifact }
    >
  | DocsPageBase<
      '/[lang=lang]/server/[version=html]/api/[operation=html]',
      { kind: 'server-api-operation'; artifact: ServerDocsArtifact; operation: ApiOperation }
    >
  | DocsPageBase<
      '/[lang=lang]/server/[version=html]/plugins',
      { kind: 'server-plugin-index'; artifact: ServerDocsArtifact }
    >
  | DocsPageBase<
      '/[lang=lang]/server/[version=html]/plugins/[plugin=html]',
      { kind: 'server-plugin-detail'; artifact: ServerDocsArtifact; plugin: PluginReference }
    >

export type DocsRouteId =
  | '/[lang=lang]'
  | '/[lang=lang]/getting-started'
  | '/[lang=lang]/[...document=html]'
  | '/[lang=lang]/editor/[...document=html]'
  | '/[lang=lang]/cli'
  | '/[lang=lang]/cli/commands/[command=html]'
  | '/[lang=lang]/library'
  | '/[lang=lang]/library/[...document=html]'
  | '/[lang=lang]/library/yaml'
  | '/[lang=lang]/library/api'
  | '/[lang=lang]/library/api/[symbol=html]'
  | '/[lang=lang]/server/[version=html]'
  | '/[lang=lang]/server/[version=html]/[...document=html]'
  | '/[lang=lang]/server/[version=html]/guides/[...slug=html]'
  | '/[lang=lang]/server/[version=html]/api'
  | '/[lang=lang]/server/[version=html]/api/[operation=html]'
  | '/[lang=lang]/server/[version=html]/plugins'
  | '/[lang=lang]/server/[version=html]/plugins/[plugin=html]'

interface RedirectEntryBase<R extends RedirectRouteId> {
  routeId: R
  params: RouteParams<R>
  destination: string
  label: string
  version?: string
}

export type RedirectRouteId =
  | '/[lang=lang]/guides/[...slug]'
  | '/[lang=lang]/guides/getting-started'
  | '/[lang=lang]/guides/server'
  | '/[lang=lang]/library/api/[symbol=html]'
  | '/[lang=lang]/library/packages/[...name]'
  | '/[lang=lang]/reference/cli/[command]'
  | '/[lang=lang]/reference/core'
  | '/[lang=lang]/reference/core/[symbol]'
  | '/[lang=lang]/reference/plugins'
  | '/[lang=lang]/reference/plugins/[plugin]'
  | '/[lang=lang]/reference/server'
  | '/[lang=lang]/reference/server/[operation]'
  | '/[lang=lang]/reference/yaml'
  | '/[lang=lang]/server'
  | '/[lang=lang]/server/api'
  | '/[lang=lang]/server/api/[operation]'
  | '/[lang=lang]/server/beta'
  | '/[lang=lang]/server/guides/[...slug]'
  | '/[lang=lang]/server/plugins'
  | '/[lang=lang]/server/plugins/[plugin]'

export type RedirectEntry = {
  [R in RedirectRouteId]: RedirectEntryBase<R>
}[RedirectRouteId]

export type ManagedRouteId = DocsRouteId | RedirectRouteId

const retiredPackageNames = [
  '',
  'core',
  'catalog',
  'plugin-sdk',
  'renderer',
  'renderer-svg',
  'renderer-html',
  'renderer-png',
] as const

const once = <T>(load: () => Promise<T>) => {
  let value: Promise<T> | undefined
  return () => (value ??= load())
}

function serverSearchScope(
  artifact: ServerDocsArtifact,
  versions: ServerVersionsModel,
): SearchScope {
  const { latest, beta } = versions.aliases
  if (artifact.release.version === latest || (!latest && artifact.release.version === beta)) {
    return 'default'
  }
  return artifact.release.channel === 'stable' ? 'archive' : 'prerelease'
}

function selectedServerUrl(versions: ServerVersionsModel, lang: Lang): string {
  const selected = selectedServerArtifact(versions)
  return selected
    ? resolve('/[lang=lang]/server/[version=html]', { lang, version: selected.release.version })
    : resolve('/[lang=lang]', { lang })
}

async function buildDocsPages(): Promise<readonly DocsPage[]> {
  const [repositoryDocs, versions, core, cli, yaml] = await Promise.all([
    loadRepositoryDocs(),
    loadServerVersions(),
    loadCoreReference(),
    loadCliReference(),
    loadYamlReference(),
  ])

  const cliOverview = repositoryDocs.pages.find(({ id }) => id === 'cli-overview')
  if (!cliOverview) throw new Error('The CLI overview is missing from repository documents')
  const libraryOverview = repositoryDocs.pages.find(({ id }) => id === 'library-overview')
  if (!libraryOverview) throw new Error('The Library overview is missing from repository documents')

  const projectPages = repositoryDocs.pages.filter(
    ({ owner, publication }) => owner === 'project' && publication !== 'private',
  )
  const editorPages = repositoryDocs.pages.filter(
    ({ owner, publication }) => owner === 'editor' && publication !== 'private',
  )
  const libraryDocPages = repositoryDocs.pages.filter(
    ({ owner, route, publication }) =>
      owner === 'library' && route !== 'overview' && publication !== 'private',
  )

  const pages: DocsPage[] = [
    // Home (`/[lang=lang]`)
    ...langs.map((lang): DocsPage => {
      const params = { lang }
      const text = homeText(lang)
      return {
        routeId: '/[lang=lang]',
        params,
        url: resolve('/[lang=lang]', params),
        lang,
        title: siteName,
        pageTitle: text.title,
        description: text.description,
        llmsScope: 'overview',
        searchable: true,
        searchScope: 'default',
        source: { kind: 'home', serverPath: selectedServerUrl(versions, lang) },
      }
    }),

    // Getting started (`/[lang=lang]/getting-started`)
    ...langs.map((lang): DocsPage => {
      const params = { lang }
      const labels = gettingStartedText(lang)
      return {
        routeId: '/[lang=lang]/getting-started',
        params,
        url: resolve('/[lang=lang]/getting-started', params),
        lang,
        title: labels.title,
        pageTitle: labels.title,
        description: labels.description,
        llmsScope: 'overview',
        searchable: true,
        searchScope: 'default',
        source: { kind: 'getting-started', serverPath: selectedServerUrl(versions, lang) },
      }
    }),

    // Project repository documents (`/[lang=lang]/[...document=html]`)
    ...projectPages.flatMap((page) =>
      langs.map((lang): DocsPage => {
        const params = { lang, document: page.route }
        const localized = localizedPage(page, lang)
        return {
          routeId: '/[lang=lang]/[...document=html]',
          params,
          url: resolve('/[lang=lang]/[...document=html]', params),
          lang,
          title: localized.title,
          pageTitle: localized.title,
          description: localized.description,
          llmsScope: 'overview',
          searchable: page.searchable,
          searchScope: 'default',
          source: {
            kind: 'repository',
            page,
            pages: repositoryDocs.pages,
            sourceRef: repositoryDocs.sourceCommit,
            fallbackNote: 'document',
          },
        }
      }),
    ),

    // Editor repository documents (`/[lang=lang]/editor/[...document=html]`)
    ...editorPages.flatMap((page) =>
      langs.map((lang): DocsPage => {
        const params = { lang, document: page.route === 'overview' ? '' : page.route }
        const localized = localizedPage(page, lang)
        return {
          routeId: '/[lang=lang]/editor/[...document=html]',
          params,
          url: resolve('/[lang=lang]/editor/[...document=html]', params),
          lang,
          title: localized.title,
          pageTitle: localized.title,
          description: localized.description,
          llmsScope: 'overview',
          searchable: page.searchable,
          searchScope: 'default',
          source: {
            kind: 'repository',
            page,
            pages: repositoryDocs.pages,
            sourceRef: repositoryDocs.sourceCommit,
            fallbackNote: 'document',
          },
        }
      }),
    ),

    // CLI landing (`/[lang=lang]/cli`)
    ...langs.map((lang): DocsPage => {
      const params = { lang }
      const text = cliOverviewText(lang)
      return {
        routeId: '/[lang=lang]/cli',
        params,
        url: resolve('/[lang=lang]/cli', params),
        lang,
        title: text.title,
        pageTitle: text.title,
        description: text.description,
        llmsScope: 'cli',
        searchable: true,
        searchScope: 'default',
        source: {
          kind: 'cli-overview',
          page: cliOverview,
          pages: repositoryDocs.pages,
          sourceRef: repositoryDocs.sourceCommit,
          cli,
        },
      }
    }),

    // CLI commands (`/[lang=lang]/cli/commands/[command=html]`)
    ...cli.commands.flatMap((command) =>
      langs.map((lang): DocsPage => {
        const params = { lang, command: command.name }
        return {
          routeId: '/[lang=lang]/cli/commands/[command=html]',
          params,
          url: resolve('/[lang=lang]/cli/commands/[command=html]', params),
          lang,
          title: command.usage,
          pageTitle: command.usage,
          description: command.summary,
          llmsScope: 'cli',
          searchable: true,
          searchScope: 'default',
          sourceUrl: cli.source.url,
          source: { kind: 'cli-command', cli, command },
        }
      }),
    ),

    // Library landing (`/[lang=lang]/library`)
    ...langs.map((lang): DocsPage => {
      const params = { lang }
      const labels = libraryOverviewText(lang, yaml.sections.length, core.symbols.length)
      return {
        routeId: '/[lang=lang]/library',
        params,
        url: resolve('/[lang=lang]/library', params),
        lang,
        title: labels.title,
        pageTitle: labels.title,
        description: labels.description,
        llmsScope: 'library',
        searchable: true,
        searchScope: 'default',
        source: {
          kind: 'library-overview',
          page: libraryOverview,
          pages: repositoryDocs.pages,
          sourceRef: repositoryDocs.sourceCommit,
          yamlSectionCount: yaml.sections.length,
          apiSymbolCount: core.symbols.length,
        },
      }
    }),

    // Library documents (`/[lang=lang]/library/[...document=html]`)
    ...libraryDocPages.flatMap((page) =>
      langs.map((lang): DocsPage => {
        const params = { lang, document: page.route }
        const localized = localizedPage(page, lang)
        return {
          routeId: '/[lang=lang]/library/[...document=html]',
          params,
          url: resolve('/[lang=lang]/library/[...document=html]', params),
          lang,
          title: localized.title,
          pageTitle: localized.title,
          description: localized.description,
          llmsScope: 'library',
          searchable: page.searchable,
          searchScope: 'default',
          source: {
            kind: 'repository',
            page,
            pages: repositoryDocs.pages,
            sourceRef: repositoryDocs.sourceCommit,
            fallbackNote: 'english',
          },
        }
      }),
    ),

    // YAML reference (`/[lang=lang]/library/yaml`)
    ...langs.map((lang): DocsPage => {
      const params = { lang }
      const labels = yamlReferenceLabels(lang)
      return {
        routeId: '/[lang=lang]/library/yaml',
        params,
        url: resolve('/[lang=lang]/library/yaml', params),
        lang,
        title: labels.title,
        pageTitle: labels.title,
        description: labels.description,
        llmsScope: 'library',
        searchable: true,
        searchScope: 'default',
        sourceUrl: yaml.source.url,
        source: { kind: 'yaml-reference', yaml },
      }
    }),

    // Core API index (`/[lang=lang]/library/api`)
    ...langs.map((lang): DocsPage => {
      const params = { lang }
      const labels = coreIndexLabels(lang, core.symbols.length)
      return {
        routeId: '/[lang=lang]/library/api',
        params,
        url: resolve('/[lang=lang]/library/api', params),
        lang,
        title: labels.title,
        pageTitle: labels.title,
        description: `${core.symbols.length} functions of ${core.package.name}`,
        llmsScope: 'library',
        searchable: true,
        searchScope: 'default',
        source: { kind: 'core-index', core },
      }
    }),

    // Core API symbols (`/[lang=lang]/library/api/[symbol=html]`)
    ...core.symbols.flatMap((symbol) =>
      langs.map((lang): DocsPage => {
        const params = { lang, symbol: symbol.name }
        return {
          routeId: '/[lang=lang]/library/api/[symbol=html]',
          params,
          url: resolve('/[lang=lang]/library/api/[symbol=html]', params),
          lang,
          title: symbol.name,
          pageTitle: symbol.name,
          description: symbol.summary,
          llmsScope: 'library',
          searchable: true,
          searchScope: 'default',
          sourceUrl: symbol.source.url,
          source: { kind: 'core-symbol', core, symbol },
        }
      }),
    ),

    // Versioned Server pages
    ...versions.versions.flatMap((artifact): DocsPage[] => {
      const version = artifact.release.version
      const scope = serverSearchScope(artifact, versions)
      const server: DocsServerMeta = {
        version,
        productVersion: artifact.release.productVersion,
        channel: artifact.release.channel,
      }
      const llmsScope = `server/${version}`
      const serverPages = artifact.pages.filter(
        ({ route, publication }) => route !== 'overview' && publication !== 'private',
      )
      const combinedPages = [
        ...repositoryDocs.pages.filter(({ owner }) => owner !== 'server'),
        ...artifact.pages,
      ]
      const sourceRef = artifact.release.tag ?? artifact.release.sourceCommit

      return [
        // Server version landing (`/[lang=lang]/server/[version=html]`)
        ...langs.map((lang): DocsPage => {
          const params = { lang, version }
          const guides = localizedGuides(artifact, lang)
          const overview = guides.find(({ id }) => id === 'server.overview')
          if (!overview) throw new Error(`Server ${version} has no localized overview guide`)
          const text = serverOverviewText(lang, artifact.release.productVersion)
          return {
            routeId: '/[lang=lang]/server/[version=html]',
            params,
            url: resolve('/[lang=lang]/server/[version=html]', params),
            lang,
            title: text.title,
            pageTitle: text.title,
            description: text.description,
            llmsScope,
            searchable: true,
            searchScope: scope,
            server,
            source: {
              kind: 'server-overview',
              artifact,
              overview,
              guides: guides.filter(({ id }) => id !== 'server.overview'),
            },
          }
        }),

        // Server repository documents (`/[lang=lang]/server/[version=html]/[...document=html]`)
        ...serverPages.flatMap((page) =>
          langs.map((lang): DocsPage => {
            const params = { lang, version, document: page.route }
            const localized = localizedPage(page, lang)
            return {
              routeId: '/[lang=lang]/server/[version=html]/[...document=html]',
              params,
              url: resolve('/[lang=lang]/server/[version=html]/[...document=html]', params),
              lang,
              title: localized.title,
              pageTitle: localized.title,
              description: localized.description,
              llmsScope,
              searchable: page.searchable,
              searchScope: scope,
              server,
              source: {
                kind: 'repository',
                page,
                pages: combinedPages,
                sourceRef,
                serverVersion: version,
                fallbackNote: 'document',
              },
            }
          }),
        ),

        // Server guides (`/[lang=lang]/server/[version=html]/guides/[...slug=html]`)
        ...artifact.guides.map((guide): DocsPage => {
          const params = { lang: guide.locale, version, slug: guideRouteSlug(guide) }
          return {
            routeId: '/[lang=lang]/server/[version=html]/guides/[...slug=html]',
            params,
            url: resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', params),
            lang: guide.locale,
            title: guide.title,
            pageTitle: guide.title,
            description: guide.description,
            llmsScope,
            searchable: guide.id !== 'server.overview',
            searchScope: scope,
            server,
            source: { kind: 'server-guide', artifact, guide },
          }
        }),

        // Server API index (`/[lang=lang]/server/[version=html]/api`)
        ...langs.map((lang): DocsPage => {
          const params = { lang, version }
          const { operations } = artifact.references.api
          const labels = serverApiIndexLabels(lang, operations.length)
          return {
            routeId: '/[lang=lang]/server/[version=html]/api',
            params,
            url: resolve('/[lang=lang]/server/[version=html]/api', params),
            lang,
            title: labels.title,
            pageTitle: labels.title,
            description: `${operations.length} OpenAPI operations`,
            llmsScope,
            searchable: true,
            searchScope: scope,
            server,
            source: { kind: 'server-api-index', artifact },
          }
        }),

        // Server API operations (`/[lang=lang]/server/[version=html]/api/[operation=html]`)
        ...artifact.references.api.operations.flatMap((operation) =>
          langs.map((lang): DocsPage => {
            const params = { lang, version, operation: operation.id }
            return {
              routeId: '/[lang=lang]/server/[version=html]/api/[operation=html]',
              params,
              url: resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', params),
              lang,
              title: operation.summary,
              pageTitle: operation.summary,
              description: operation.summary,
              llmsScope,
              searchable: true,
              searchScope: scope,
              server,
              sourceUrl: operation.source.url,
              source: { kind: 'server-api-operation', artifact, operation },
            }
          }),
        ),

        // Server plugin index (`/[lang=lang]/server/[version=html]/plugins`)
        ...langs.map((lang): DocsPage => {
          const params = { lang, version }
          const { plugins } = artifact.references.plugins
          const labels = pluginIndexLabels(lang, plugins.length)
          return {
            routeId: '/[lang=lang]/server/[version=html]/plugins',
            params,
            url: resolve('/[lang=lang]/server/[version=html]/plugins', params),
            lang,
            title: labels.title,
            pageTitle: labels.title,
            description: `${plugins.length} data source plugins`,
            llmsScope,
            searchable: true,
            searchScope: scope,
            server,
            source: { kind: 'server-plugin-index', artifact },
          }
        }),

        // Server plugins (`/[lang=lang]/server/[version=html]/plugins/[plugin=html]`)
        ...artifact.references.plugins.plugins.flatMap((plugin) =>
          langs.map((lang): DocsPage => {
            const params = { lang, version, plugin: plugin.type }
            return {
              routeId: '/[lang=lang]/server/[version=html]/plugins/[plugin=html]',
              params,
              url: resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', params),
              lang,
              title: plugin.displayName,
              pageTitle: plugin.displayName,
              description: plugin.description || `${plugin.displayName} data source plugin`,
              llmsScope,
              searchable: true,
              searchScope: scope,
              server,
              sourceUrl: plugin.source.url,
              source: { kind: 'server-plugin-detail', artifact, plugin },
            }
          }),
        ),
      ]
    }),
  ]

  // Deterministic order matching URL lexicographical order (`en` before `en/...`).
  return [...pages].sort((left, right) =>
    left.url < right.url ? -1 : left.url > right.url ? 1 : 0,
  )
}

async function buildRedirectEntries(): Promise<readonly RedirectEntry[]> {
  const [versions, core, cli] = await Promise.all([
    loadServerVersions(),
    loadCoreReference(),
    loadCliReference(),
  ])
  const selected = selectedServerArtifact(versions)
  const betaVersion = versions.aliases.beta
  const liveSymbols = new Set(core.symbols.map(({ name }) => name))
  const retiredSymbols = retiredApi.symbols.filter((name) => !liveSymbols.has(name))

  return [
    // Retired Core API symbols
    ...retiredSymbols.flatMap((symbol) =>
      langs.map((lang): RedirectEntry => ({
        routeId: '/[lang=lang]/library/api/[symbol=html]',
        params: { lang, symbol },
        destination: resolve('/[lang=lang]/library/api', { lang }),
        label: symbol,
      })),
    ),

    // Retired library package pages
    ...retiredPackageNames.flatMap((name) =>
      langs.map((lang): RedirectEntry => ({
        routeId: '/[lang=lang]/library/packages/[...name]',
        params: { lang, name },
        destination: resolve('/[lang=lang]/library', { lang }),
        label: 'Shumoku library',
      })),
    ),

    // Legacy guides/* redirects
    ...langs.map((lang): RedirectEntry => ({
      routeId: '/[lang=lang]/guides/getting-started',
      params: { lang },
      destination: resolve('/[lang=lang]/getting-started', { lang }),
      label: lang === 'ja' ? 'はじめに' : 'Getting started',
    })),
    ...langs.map((lang): RedirectEntry => ({
      routeId: '/[lang=lang]/guides/server',
      params: { lang },
      destination: selectedServerUrl(versions, lang),
      label: 'Shumoku Server',
    })),
    ...(selected
      ? langs.flatMap((lang) =>
          localizedGuides(selected, lang).map((guide): RedirectEntry => ({
            routeId: '/[lang=lang]/guides/[...slug]',
            params: { lang, slug: guide.slug },
            destination: resolve('/[lang=lang]/server/guides/[...slug]', {
              lang,
              slug: guideRouteSlug(guide),
            }),
            label: guide.title,
          })),
        )
      : []),

    // Legacy reference/* redirects
    ...cli.commands.flatMap(({ name }) =>
      langs.map((lang): RedirectEntry => ({
        routeId: '/[lang=lang]/reference/cli/[command]',
        params: { lang, command: name },
        destination: resolve('/[lang=lang]/cli/commands/[command=html]', { lang, command: name }),
        label: `Shumoku CLI · ${name}`,
      })),
    ),
    ...langs.map((lang): RedirectEntry => ({
      routeId: '/[lang=lang]/reference/core',
      params: { lang },
      destination: resolve('/[lang=lang]/library/api', { lang }),
      label: 'TypeScript API',
    })),
    ...core.symbols.flatMap(({ name }) =>
      langs.map((lang): RedirectEntry => ({
        routeId: '/[lang=lang]/reference/core/[symbol]',
        params: { lang, symbol: name },
        destination: resolve('/[lang=lang]/library/api/[symbol=html]', { lang, symbol: name }),
        label: `TypeScript API · ${name}`,
      })),
    ),
    ...langs.map((lang): RedirectEntry => ({
      routeId: '/[lang=lang]/reference/yaml',
      params: { lang },
      destination: resolve('/[lang=lang]/library/yaml', { lang }),
      label: 'Topology YAML',
    })),
    ...(selected
      ? [
          ...langs.map((lang): RedirectEntry => ({
            routeId: '/[lang=lang]/reference/plugins',
            params: { lang },
            destination: resolve('/[lang=lang]/server/plugins', { lang }),
            label: 'Server data sources',
          })),
          ...selected.references.plugins.plugins.flatMap(({ type }) =>
            langs.map((lang): RedirectEntry => ({
              routeId: '/[lang=lang]/reference/plugins/[plugin]',
              params: { lang, plugin: type },
              destination: resolve('/[lang=lang]/server/plugins/[plugin]', {
                lang,
                plugin: type,
              }),
              label: `Server data source · ${type}`,
            })),
          ),
          ...langs.map((lang): RedirectEntry => ({
            routeId: '/[lang=lang]/reference/server',
            params: { lang },
            destination: resolve('/[lang=lang]/server/api', { lang }),
            label: 'Server API',
          })),
          ...selected.references.api.operations.flatMap(({ id }) =>
            langs.map((lang): RedirectEntry => ({
              routeId: '/[lang=lang]/reference/server/[operation]',
              params: { lang, operation: id },
              destination: resolve('/[lang=lang]/server/api/[operation]', {
                lang,
                operation: id,
              }),
              label: `Server API · ${id}`,
            })),
          ),
        ]
      : []),

    // Server version alias and unversioned Server redirects
    ...(selected
      ? [
          ...langs.map((lang): RedirectEntry => ({
            routeId: '/[lang=lang]/server',
            params: { lang },
            destination: resolve('/[lang=lang]/server/[version=html]', {
              lang,
              version: selected.release.version,
            }),
            label: `Shumoku Server ${selected.release.version}`,
            version: selected.release.version,
          })),
          ...langs.map((lang): RedirectEntry => ({
            routeId: '/[lang=lang]/server/api',
            params: { lang },
            destination: resolve('/[lang=lang]/server/[version=html]/api', {
              lang,
              version: selected.release.version,
            }),
            label: 'Server API',
          })),
          ...selected.references.api.operations.flatMap(({ id }) =>
            langs.map((lang): RedirectEntry => ({
              routeId: '/[lang=lang]/server/api/[operation]',
              params: { lang, operation: id },
              destination: resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
                lang,
                version: selected.release.version,
                operation: id,
              }),
              label: `Server API · ${id}`,
            })),
          ),
          ...langs.flatMap((lang) =>
            localizedGuides(selected, lang).map((guide): RedirectEntry => ({
              routeId: '/[lang=lang]/server/guides/[...slug]',
              params: { lang, slug: guideRouteSlug(guide) },
              destination: resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', {
                lang,
                version: selected.release.version,
                slug: guideRouteSlug(guide),
              }),
              label: guide.title,
            })),
          ),
          ...langs.map((lang): RedirectEntry => ({
            routeId: '/[lang=lang]/server/plugins',
            params: { lang },
            destination: resolve('/[lang=lang]/server/[version=html]/plugins', {
              lang,
              version: selected.release.version,
            }),
            label: 'Server data sources',
          })),
          ...selected.references.plugins.plugins.flatMap(({ type }) =>
            langs.map((lang): RedirectEntry => ({
              routeId: '/[lang=lang]/server/plugins/[plugin]',
              params: { lang, plugin: type },
              destination: resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', {
                lang,
                version: selected.release.version,
                plugin: type,
              }),
              label: `Server data source · ${type}`,
            })),
          ),
        ]
      : []),
    ...(betaVersion
      ? langs.map((lang): RedirectEntry => ({
          routeId: '/[lang=lang]/server/beta',
          params: { lang },
          destination: resolve('/[lang=lang]/server/[version=html]', {
            lang,
            version: betaVersion,
          }),
          label: `Shumoku Server ${betaVersion}`,
          version: betaVersion,
        }))
      : []),
  ]
}

/** Every canonical documentation page on the site, cached for the duration of the build. */
export const loadDocsPages = once(buildDocsPages)

/** Every compatibility redirect and version alias route, cached for the duration of the build. */
export const loadRedirectEntries = once(buildRedirectEntries)

const loadPagesByUrl = once(async () => {
  const pages = await loadDocsPages()
  return new Map(pages.map((page) => [page.url, page]))
})

function sameParams(left: Record<string, string>, right: Record<string, string>): boolean {
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key])
}

/** All prerender entries for a given SvelteKit route id (canonical pages + redirects). */
export async function routeEntries<R extends ManagedRouteId>(
  routeId: R,
): Promise<Array<RouteParams<R>>> {
  const [docs, redirects] = await Promise.all([loadDocsPages(), loadRedirectEntries()])
  const fromDocs = docs
    .filter((entry) => entry.routeId === routeId)
    .map((entry) => entry.params as RouteParams<R>)
  const fromRedirects = redirects
    .filter((entry) => entry.routeId === routeId)
    .map((entry) => entry.params as RouteParams<R>)
  return [...fromDocs, ...fromRedirects]
}

/** Looks up a canonical documentation page by its route id and params. */
export async function findDocsPage<R extends DocsRouteId>(
  routeId: R,
  params: RouteParams<R>,
): Promise<Extract<DocsPage, { routeId: R }> | undefined> {
  const pages = await loadDocsPages()
  return pages.find(
    (entry): entry is Extract<DocsPage, { routeId: R }> =>
      entry.routeId === routeId &&
      sameParams(entry.params as Record<string, string>, params as Record<string, string>),
  )
}

/** Looks up a redirect entry by its route id and params. */
export async function findRedirectEntry<R extends RedirectRouteId>(
  routeId: R,
  params: RouteParams<R>,
): Promise<Extract<RedirectEntry, { routeId: R }> | undefined> {
  const entries = await loadRedirectEntries()
  return entries.find(
    (entry): entry is Extract<RedirectEntry, { routeId: R }> =>
      entry.routeId === routeId &&
      sameParams(entry.params as Record<string, string>, params as Record<string, string>),
  )
}

/** Looks up a canonical documentation page by its root-relative pathname (e.g. `/en/library`). */
export async function findDocsPageByPathname(pathname: string): Promise<DocsPage | undefined> {
  return (await loadPagesByUrl()).get(pathname)
}

function absoluteSiteUrl(pathname: string): string {
  return new URL(pathname, siteUrl).href
}

async function pageBody(
  page: DocsPage,
): Promise<{ markdown: string; sections: SearchDocument['sections'] }> {
  const { lang, url, source } = page
  switch (source.kind) {
    case 'home':
      return homeContent(lang, url, {
        gettingStarted: resolve('/[lang=lang]/getting-started', { lang }),
        library: resolve('/[lang=lang]/library', { lang }),
        cli: resolve('/[lang=lang]/cli', { lang }),
        server: source.serverPath,
        overview: resolve('/[lang=lang]/[...document=html]', { lang, document: 'overview' }),
      })

    case 'getting-started':
      return gettingStartedContent(lang, url, {
        library: resolve('/[lang=lang]/library', { lang }),
        cli: resolve('/[lang=lang]/cli', { lang }),
        server: source.serverPath,
      })

    case 'repository': {
      const localized = localizedPage(source.page, lang)
      const serverVersion = 'serverVersion' in source ? source.serverVersion : undefined
      const prepared = prepareRepositoryMarkdown(
        source.page,
        source.pages,
        lang,
        source.sourceRef,
        { stripTitle: true, ...(serverVersion ? { serverVersion } : {}) },
      )
      const notice = page.server ? versionNoticeText(lang, page.server.channel) : undefined
      const fallback = localized.fallback ? fallbackNoteText(lang, source.fallbackNote) : undefined
      return {
        markdown: joinBlocks([
          notice,
          localized.source.file,
          localized.description,
          fallback,
          absolutizeMarkdownLinks(prepared, siteUrl),
        ]),
        sections: await markdownSearchSections(prepared, url, page.pageTitle, {
          intro: joinText([notice, localized.source.file, localized.description, fallback]),
        }),
      }
    }

    case 'cli-overview': {
      const localized = localizedPage(source.page, lang)
      const prepared = prepareRepositoryMarkdown(
        source.page,
        source.pages,
        lang,
        source.sourceRef,
        { stripTitle: true },
      )
      const text = cliOverviewText(lang)
      const eyebrow = `${source.cli.package.name} · ${source.cli.package.version}`
      const fallback = localized.fallback ? fallbackNoteText(lang, 'english') : undefined
      const commandList = source.cli.commands
        .map((command) => {
          const href = resolve('/[lang=lang]/cli/commands/[command=html]', {
            lang,
            command: command.name,
          })
          return `- [\`${command.usage}\`](${absoluteSiteUrl(href)}) — ${command.summary}`
        })
        .join('\n')
      return {
        markdown: joinBlocks([
          eyebrow,
          text.description,
          fallback,
          absolutizeMarkdownLinks(prepared, siteUrl),
          `## ${text.commandReference}`,
          commandList,
        ]),
        sections: await markdownSearchSections(prepared, url, page.pageTitle, {
          intro: joinText([eyebrow, text.description, fallback]),
          outro: joinText([
            text.commandReference,
            ...source.cli.commands.flatMap((command) => [command.usage, command.summary]),
          ]),
        }),
      }
    }

    case 'cli-command':
      return cliCommandContent(lang, url, source.cli, source.command)

    case 'library-overview': {
      const localized = localizedPage(source.page, lang)
      const prepared = prepareRepositoryMarkdown(
        source.page,
        source.pages,
        lang,
        source.sourceRef,
        { stripTitle: true },
      )
      const labels = libraryOverviewText(lang, source.yamlSectionCount, source.apiSymbolCount)
      const fallback = localized.fallback ? fallbackNoteText(lang, 'english') : undefined
      const yamlHref = resolve('/[lang=lang]/library/yaml', { lang })
      const apiHref = resolve('/[lang=lang]/library/api', { lang })
      const referenceList = [
        `- [**${labels.yaml}**](${absoluteSiteUrl(yamlHref)}) — ${labels.yamlDescription}`,
        `- [**${labels.api}**](${absoluteSiteUrl(apiHref)}) — ${labels.apiDescription}`,
      ].join('\n')
      return {
        markdown: joinBlocks([
          '@shumoku packages',
          labels.description,
          fallback,
          absolutizeMarkdownLinks(prepared, siteUrl),
          `## ${labels.reference}`,
          referenceList,
        ]),
        sections: await markdownSearchSections(prepared, url, page.pageTitle, {
          intro: joinText(['@shumoku packages', labels.description, fallback]),
          outro: joinText([
            labels.reference,
            labels.yaml,
            labels.yamlDescription,
            labels.api,
            labels.apiDescription,
          ]),
        }),
      }
    }

    case 'yaml-reference':
      return yamlReferenceContent(lang, url, source.yaml)

    case 'core-index':
      return coreIndexContent(lang, url, source.core, (symbol) =>
        resolve('/[lang=lang]/library/api/[symbol=html]', { lang, symbol }),
      )

    case 'core-symbol':
      return coreSymbolContent(lang, url, source.core, source.symbol)

    case 'server-overview': {
      const version = source.artifact.release.version
      const prepared = versionedGuideBody(source.overview.body, lang, version)
      const text = serverOverviewText(lang, source.artifact.release.productVersion)
      const eyebrow = serverEyebrow(source.artifact)
      const notice = versionNoticeText(lang, source.artifact.release.channel)
      const apiHref = resolve('/[lang=lang]/server/[version=html]/api', { lang, version })
      const pluginsHref = resolve('/[lang=lang]/server/[version=html]/plugins', { lang, version })
      const apiCount = source.artifact.references.api.operations.length
      const pluginCount = source.artifact.references.plugins.plugins.length
      const docList = [
        `- [**Server API**](${absoluteSiteUrl(apiHref)}) — OpenAPI · ${apiCount}`,
        `- [**Plugins**](${absoluteSiteUrl(pluginsHref)}) — Descriptors · ${pluginCount}`,
      ].join('\n')
      const guideList = source.guides
        .map((guide) => {
          const href = resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', {
            lang,
            version,
            slug: guideRouteSlug(guide),
          })
          return `- [**${guide.title}**](${absoluteSiteUrl(href)}) — ${guide.description}`
        })
        .join('\n')
      return {
        markdown: joinBlocks([
          notice,
          eyebrow,
          text.description,
          absolutizeMarkdownLinks(prepared, siteUrl),
          `## ${text.documentation}`,
          docList,
          `## ${text.guides}`,
          guideList,
        ]),
        sections: await markdownSearchSections(prepared, url, page.pageTitle, {
          intro: joinText([notice, eyebrow, text.description]),
          outro: joinText([
            text.documentation,
            `Server API OpenAPI · ${apiCount}`,
            `Plugins Descriptors · ${pluginCount}`,
            text.guides,
            ...source.guides.flatMap((guide) => [guide.title, guide.description]),
          ]),
        }),
      }
    }

    case 'server-guide': {
      const version = source.artifact.release.version
      const prepared = versionedGuideBody(source.guide.body, lang, version)
      const eyebrow = `${source.guide.owner} · ${source.guide.status}`
      const notice = versionNoticeText(lang, source.artifact.release.channel)
      return {
        markdown: joinBlocks([
          notice,
          eyebrow,
          source.guide.description,
          absolutizeMarkdownLinks(prepared, siteUrl),
        ]),
        sections: await markdownSearchSections(prepared, url, page.pageTitle, {
          intro: joinText([notice, eyebrow, source.guide.description]),
        }),
      }
    }

    case 'server-api-index': {
      const version = source.artifact.release.version
      return serverApiIndexContent(
        lang,
        url,
        source.artifact.references.api,
        (operation) =>
          resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
            lang,
            version,
            operation,
          }),
        source.artifact.release.channel,
      )
    }

    case 'server-api-operation':
      return serverApiOperationContent(
        lang,
        url,
        source.artifact.references.api.api,
        source.operation,
        source.artifact.release.channel,
      )

    case 'server-plugin-index': {
      const version = source.artifact.release.version
      return pluginIndexContent(
        lang,
        url,
        source.artifact.references.plugins,
        (plugin) =>
          resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', {
            lang,
            version,
            plugin,
          }),
        source.artifact.release.channel,
      )
    }

    case 'server-plugin-detail':
      return pluginDetailContent(lang, url, source.plugin, source.artifact.release.channel)
  }
}

/** The standalone Markdown mirror emitted at `<page>.md`. */
export async function pageMarkdown(page: DocsPage): Promise<string> {
  const { markdown } = await pageBody(page)
  const canonicalUrl = absoluteSiteUrl(page.url)
  const meta = [
    `Canonical: ${canonicalUrl}`,
    `Language: ${page.lang}`,
    ...(page.server
      ? [
          `Server documentation version: ${page.server.version}`,
          `Product version: ${page.server.productVersion}`,
          `Channel: ${page.server.channel}`,
        ]
      : []),
  ].join('\n')
  return `# ${page.title}\n\n${meta}\n\n${markdown}\n`
}

/** The MiniSearch document for a searchable page. */
export async function pageSearchDocument(page: DocsPage, id: number): Promise<SearchDocument> {
  const { sections } = await pageBody(page)
  return { id, url: page.url, page: page.pageTitle, sections }
}

/** Builds a serialized MiniSearch index for the given searchable pages. */
export async function buildSearchIndex(pages: readonly DocsPage[]): Promise<string> {
  const documents = await Promise.all(pages.map((page, id) => pageSearchDocument(page, id)))
  const index = new MiniSearch<SearchDocument>(indexOptions)
  index.addAll(documents)
  return JSON.stringify(index)
}

export interface LlmsScopeGroup {
  lang: Lang
  scope: string
  fullScope: string
  pages: DocsPage[]
}

/** Groups canonical pages by their `llms.txt` scope (`<lang>/<llmsScope>`), sorted by scope name. */
export function groupPagesByLlmsScope(pages: readonly DocsPage[]): LlmsScopeGroup[] {
  const grouped = pages.reduce((map, page) => {
    const fullScope = `${page.lang}/${page.llmsScope}`
    const existing = map.get(fullScope)
    return map.set(fullScope, {
      lang: page.lang,
      scope: page.llmsScope,
      fullScope,
      pages: [...(existing?.pages ?? []), page],
    })
  }, new Map<string, LlmsScopeGroup>())
  return [...grouped.values()].sort((left, right) => left.fullScope.localeCompare(right.fullScope))
}

export function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}
