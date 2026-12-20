import MiniSearch from 'minisearch'
import { indexOptions, type SearchDocument } from '#lib/search.js'
import { absoluteSiteUrl, type DocsPage } from '#lib/server/page-source.js'
import type { Lang } from '#lib/site.js'

const once = <T>(load: () => Promise<T>) => {
  let value: Promise<T> | undefined
  return () => (value ??= load())
}

// Each canonical route colocates a `source.ts` exporting `pages()`; Vite collects them all here.
const sources = import.meta.glob<{ pages: () => Promise<readonly DocsPage[]> }>(
  '../../routes/**/source.ts',
  { eager: true },
)

/** Every canonical documentation page on the site, cached for the build and sorted by URL. */
export const loadDocsPages = once(async (): Promise<readonly DocsPage[]> => {
  const lists = await Promise.all(Object.values(sources).map((source) => source.pages()))
  return lists
    .flat()
    .sort((left, right) => (left.url < right.url ? -1 : left.url > right.url ? 1 : 0))
})

const loadPagesByUrl = once(async () => {
  const pages = await loadDocsPages()
  return new Map(pages.map((page) => [page.url, page]))
})

/** Looks up a canonical documentation page by its root-relative pathname (e.g. `/en/library`). */
export async function findDocsPageByPathname(pathname: string): Promise<DocsPage | undefined> {
  return (await loadPagesByUrl()).get(pathname)
}

/** The standalone Markdown mirror emitted at `<page>.md`. */
export async function pageMarkdown(page: DocsPage): Promise<string> {
  const { markdown } = await page.content()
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
  const { sections } = await page.content()
  return { id, url: page.url, page: page.pageTitle ?? page.title, sections }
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
