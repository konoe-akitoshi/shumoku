import { resolve } from '$app/paths'
import type {
  RepositoryPage,
  ServerDocsArtifact,
  ServerDocsChannel,
  ServerVersionsModel,
} from '#lib/docs-model.js'
import { absolutizeMarkdownLinks, markdownSearchSections } from '#lib/markdown.js'
import { fallbackNoteText, joinBlocks, joinText, versionNoticeText } from '#lib/reference/format.js'
import { localizedPage, prepareRepositoryMarkdown } from '#lib/repository-docs.js'
import type { SearchSection } from '#lib/search.js'
import { selectedServerArtifact } from '#lib/server-version.js'
import { type Lang, siteUrl } from '#lib/site.js'

export type SearchScope = 'default' | 'archive' | 'prerelease'

export interface DocsServerMeta {
  version: string
  productVersion: string
  channel: ServerDocsChannel
}

export interface PageContent {
  markdown: string
  sections: SearchSection[]
}

/** One canonical documentation page contributed by a route's colocated `source.ts`. */
export interface DocsPage {
  url: string
  lang: Lang
  /** Canonical title without ` · Shumoku Docs` (used in `.md` `# Title` and `llms.txt`). */
  title: string
  /** Heading title indexed by search (`<h1>` text; defaults to `title`). */
  pageTitle?: string
  /** Scoped `llms.txt` bucket under `/${lang}/<llmsScope>/llms.txt`. */
  llmsScope: string
  searchable: boolean
  searchScope: SearchScope
  server?: DocsServerMeta
  content: () => Promise<PageContent> | PageContent
}

export function absoluteSiteUrl(pathname: string): string {
  return new URL(pathname, siteUrl).href
}

export function serverMeta(artifact: ServerDocsArtifact): DocsServerMeta {
  return {
    version: artifact.release.version,
    productVersion: artifact.release.productVersion,
    channel: artifact.release.channel,
  }
}

export function serverSearchScope(
  artifact: ServerDocsArtifact,
  versions: ServerVersionsModel,
): SearchScope {
  const { latest, beta } = versions.aliases
  if (artifact.release.version === latest || (!latest && artifact.release.version === beta)) {
    return 'default'
  }
  return artifact.release.channel === 'stable' ? 'archive' : 'prerelease'
}

export function selectedServerUrl(versions: ServerVersionsModel, lang: Lang): string {
  const selected = selectedServerArtifact(versions)
  return selected
    ? resolve('/[lang=lang]/server/[version=html]', { lang, version: selected.release.version })
    : resolve('/[lang=lang]', { lang })
}

/** Shared Markdown + search section builder for repository Markdown documents. */
export async function repositoryPageContent(options: {
  page: RepositoryPage
  pages: RepositoryPage[]
  lang: Lang
  url: string
  sourceRef: string
  fallbackNote?: 'document' | 'english'
  serverVersion?: string
  channel?: ServerDocsChannel
}): Promise<PageContent> {
  const {
    page,
    pages,
    lang,
    url,
    sourceRef,
    fallbackNote = 'document',
    serverVersion,
    channel,
  } = options
  const localized = localizedPage(page, lang)
  const prepared = prepareRepositoryMarkdown(page, pages, lang, sourceRef, {
    stripTitle: true,
    ...(serverVersion ? { serverVersion } : {}),
  })
  const notice = channel ? versionNoticeText(lang, channel) : undefined
  const fallback = localized.fallback ? fallbackNoteText(lang, fallbackNote) : undefined
  return {
    markdown: joinBlocks([
      notice,
      localized.source.file,
      localized.description,
      fallback,
      absolutizeMarkdownLinks(prepared, siteUrl),
    ]),
    sections: await markdownSearchSections(prepared, url, localized.title, {
      intro: joinText([notice, localized.source.file, localized.description, fallback]),
    }),
  }
}
