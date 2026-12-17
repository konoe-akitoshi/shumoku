import type { Options, SearchOptions, SearchResult } from 'minisearch'

/** A page's top, before its first heading, or one of its `h2` / `h3` sections. */
export interface SearchSection {
  /** The page's path, with `#heading` for a section. */
  url: string
  title: string
  text: string
}

/**
 * One searchable page. The build writes them into `/search/<lang>/<scope>.json`
 * (`scripts/generate/generate-search-index.ts`); a page is ranked as a whole, as Pagefind ranked
 * it, and its sections give the excerpts and the section links.
 */
export interface SearchDocument {
  id: number
  url: string
  page: string
  sections: SearchSection[]
}

/** The index a page searches: shared documents with the current Server release, or one version. */
export function searchIndexPath(lang: string, serverVersion?: string): string {
  return `/search/${lang}/${serverVersion ? `server/${serverVersion}` : 'default'}.json`
}

// Words as `Intl.Segmenter` finds them, so Japanese, which has no spaces, splits into words too.
const segmenter = new Intl.Segmenter('ja', { granularity: 'word' })
function tokenize(text: string): string[] {
  return Array.from(segmenter.segment(text))
    .filter((segment) => segment.isWordLike)
    .map((segment) => segment.segment)
}

// Tuned against the Pagefind ranking this search replaced: its BM25 constants (term saturation
// 1.4, length normalization 0.75), a title above headings above text, and no typo tolerance.
const searchOptions: SearchOptions = {
  boost: { page: 3, headings: 2, text: 1 },
  bm25: { k: 1.4, b: 0.75, d: 0.5 },
  combineWith: 'AND',
  // The last word may be one the reader is still typing, or a plural.
  prefix: (_term, index, terms) => index === terms.length - 1,
  weights: { prefix: 0.9, fuzzy: 0 },
}

/** The index options: the build and the browser must agree on them. */
export const indexOptions: Options<SearchDocument> = {
  fields: ['page', 'headings', 'text'],
  storeFields: ['url', 'page', 'sections'],
  extractField: (document, field) => {
    if (field === 'headings')
      return document.sections
        .slice(1)
        .map((section) => section.title)
        .join(' ')
    if (field === 'text') return document.sections.map((section) => section.text).join(' ')
    // The stored fields too are read through here.
    return document[field as keyof SearchDocument]
  },
  tokenize,
  searchOptions,
}

export type Excerpt = Array<{ text: string; match: boolean }>

const excerptLength = 180

/** About `excerptLength` characters of `text` around the first match, the matches marked. */
export function excerpt(text: string, terms: readonly string[]): Excerpt {
  const words = terms.filter((term) => term.length > 0)
  const pattern = words.length
    ? new RegExp(
        [...words]
          .sort((a, b) => b.length - a.length)
          .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('|'),
        'giu',
      )
    : undefined
  const first = pattern ? text.search(pattern) : -1
  const start = Math.max(0, Math.min(first - excerptLength / 3, text.length - excerptLength))
  const window = text.slice(start, start + excerptLength)
  const prefix = start > 0 ? '… ' : ''
  const suffix = start + excerptLength < text.length ? ' …' : ''
  if (!pattern) return [{ text: `${prefix}${window}${suffix}`, match: false }]
  const parts: Excerpt = []
  let at = 0
  for (const found of window.matchAll(pattern)) {
    const index = found.index
    if (index > at) parts.push({ text: window.slice(at, index), match: false })
    parts.push({ text: found[0], match: true })
    at = index + found[0].length
  }
  if (at < window.length) parts.push({ text: window.slice(at), match: false })
  return [
    ...(prefix ? [{ text: prefix, match: false }] : []),
    ...parts,
    ...(suffix ? [{ text: suffix, match: false }] : []),
  ]
}

export interface SearchHit {
  url: string
  title: string
  excerpt: Excerpt
  sections: Array<{ url: string; title: string; excerpt: Excerpt }>
}

function occurrences(section: SearchSection, pattern: RegExp): number {
  return (`${section.title} ${section.text}`.match(pattern) ?? []).length
}

/**
 * A matched page as the results show it: the excerpt of its section with the most matches, and
 * up to three of its other sections with the most matches, in page order.
 */
export function toHit(result: SearchResult): SearchHit {
  const sections: SearchSection[] = result['sections']
  const pattern = new RegExp(
    result.terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '$^',
    'giu',
  )
  const counted = sections.map((section, order) => ({
    section,
    order,
    count: occurrences(section, pattern),
  }))
  const best = counted.reduce((a, b) => (b.count > a.count ? b : a))
  const top = new Set(
    counted
      .slice(1)
      .filter(({ count }) => count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 3),
  )
  return {
    url: String(result['url']),
    title: String(result['page']),
    excerpt: excerpt(best.section.text, result.terms),
    sections: counted
      .filter((entry) => top.has(entry))
      .map(({ section }) => ({
        url: section.url,
        title: section.title,
        excerpt: excerpt(section.text, result.terms),
      })),
  }
}
