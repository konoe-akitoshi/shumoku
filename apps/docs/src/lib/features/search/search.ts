import type { Options, SearchOptions, SearchResult } from 'minisearch'
import { Val } from 'valof'

export type SearchDocumentId = Val<'SearchDocumentId', number>
export const SearchDocumentId = Val.companion<SearchDocumentId>().build()

export type SearchUrl = Val<'SearchUrl', string>
export const SearchUrl = Val.companion<SearchUrl>().build()

export type SearchTitle = Val<'SearchTitle', string>
export const SearchTitle = Val.companion<SearchTitle>().build()

export type SearchText = Val<'SearchText', string>
export const SearchText = Val.companion<SearchText>().build()

/** A page's top, before its first heading, or one of its `h2` / `h3` sections. */
export type SearchSection = Val<
  'SearchSection',
  {
    /** The page's path, with `#heading` for a section. */
    url: SearchUrl
    title: SearchTitle
    text: SearchText
  }
>
export const SearchSection = Val.companion<SearchSection>()
  .implCreate((url: string, title: string, text: string) => ({
    url: SearchUrl.seal(url),
    title: SearchTitle.seal(title),
    text: SearchText.seal(text),
  }))
  .build()

/**
 * One searchable page. Prerendered into `/search/<lang>/<scope>.json` from `src/lib/server/pages.ts`;
 * a page is ranked as a whole, as Pagefind ranked it, and its sections give the excerpts and the
 * section links.
 */
export type SearchDocument = Val<
  'SearchDocument',
  {
    id: SearchDocumentId
    url: SearchUrl
    page: SearchTitle
    sections: SearchSection[]
  }
>
export const SearchDocument = Val.companion<SearchDocument>()
  .implCreate((id: number, url: string, page: string, sections: readonly SearchSection[]) => ({
    id: SearchDocumentId.seal(id),
    url: SearchUrl.seal(url),
    page: SearchTitle.seal(page),
    sections: [...sections],
  }))
  .build()

export type SearchIndexPath = Val<'SearchIndexPath', string>
export const SearchIndexPath = Val.companion<SearchIndexPath>().build()

/** The index a page searches: shared documents with the current Server release, or one version. */
export function searchIndexPath(lang: string, serverVersion?: string): SearchIndexPath {
  return SearchIndexPath.seal(
    `/search/${lang}/${serverVersion ? `server/${serverVersion}` : 'default'}.json`,
  )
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

export type ExcerptText = Val<'ExcerptText', string>
export const ExcerptText = Val.companion<ExcerptText>().build()

export type ExcerptMatch = Val<'ExcerptMatch', boolean>
export const ExcerptMatch = Val.companion<ExcerptMatch>().build()

export type ExcerptPart = Val<'ExcerptPart', { text: ExcerptText; match: ExcerptMatch }>
export const ExcerptPart = Val.companion<ExcerptPart>()
  .implCreate((text: string, match: boolean) => ({
    text: ExcerptText.seal(text),
    match: ExcerptMatch.seal(match),
  }))
  .build()

export type Excerpt = Val<'Excerpt', ExcerptPart[]>
export const Excerpt = Val.companion<Excerpt>().build()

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
  if (!pattern) return Excerpt.seal([ExcerptPart.create(`${prefix}${window}${suffix}`, false)])
  const parts: ExcerptPart[] = []
  let at = 0
  for (const found of window.matchAll(pattern)) {
    const index = found.index
    if (index > at) parts.push(ExcerptPart.create(window.slice(at, index), false))
    parts.push(ExcerptPart.create(found[0], true))
    at = index + found[0].length
  }
  if (at < window.length) parts.push(ExcerptPart.create(window.slice(at), false))
  return Excerpt.seal([
    ...(prefix ? [ExcerptPart.create(prefix, false)] : []),
    ...parts,
    ...(suffix ? [ExcerptPart.create(suffix, false)] : []),
  ])
}

export type SearchHitSection = Val<
  'SearchHitSection',
  {
    url: SearchUrl
    title: SearchTitle
    excerpt: Excerpt
  }
>
export const SearchHitSection = Val.companion<SearchHitSection>().build()

export type SearchHit = Val<
  'SearchHit',
  {
    url: SearchUrl
    title: SearchTitle
    excerpt: Excerpt
    sections: SearchHitSection[]
  }
>
export const SearchHit = Val.companion<SearchHit>().build()

function occurrences(section: SearchSection, pattern: RegExp): number {
  return (`${section.title} ${section.text}`.match(pattern) ?? []).length
}

/**
 * A matched page as the results show it: the excerpt of its section with the most matches, and
 * up to three of its other sections with the most matches, in page order.
 */
export function toHit(result: SearchResult): SearchHit {
  const rawSections: Array<{ url: string; title: string; text: string }> = result['sections']
  const sections = rawSections.map((section) =>
    SearchSection.create(section.url, section.title, section.text),
  )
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
  return SearchHit.seal({
    url: SearchUrl.seal(String(result['url'])),
    title: SearchTitle.seal(String(result['page'])),
    excerpt: excerpt(best.section.text, result.terms),
    sections: counted
      .filter((entry) => top.has(entry))
      .map(({ section }) =>
        SearchHitSection.seal({
          url: section.url,
          title: section.title,
          excerpt: excerpt(section.text, result.terms),
        }),
      ),
  })
}
