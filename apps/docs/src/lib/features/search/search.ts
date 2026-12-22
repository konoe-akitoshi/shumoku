import type { Options, SearchOptions, SearchResult } from 'minisearch'
import { Val } from 'valof'
import { SearchSection } from '#lib/domain/search-section.ts'
import type { ServerVersion } from '#lib/domain/server-version.ts'

const EXCERPT_LENGTH = 180
const SEGMENTER = new Intl.Segmenter('ja', { granularity: 'word' })

// Tuned against the Pagefind ranking this search replaced: its BM25 constants (term saturation
// 1.4, length normalization 0.75), a title above headings above text, and no typo tolerance.
const SEARCH_OPTIONS: SearchOptions = {
  boost: { page: 3, headings: 2, text: 1 },
  bm25: { k: 1.4, b: 0.75, d: 0.5 },
  combineWith: 'AND',
  // The last word may be one the reader is still typing, or a plural.
  prefix: (_term, index, terms) => index === terms.length - 1,
  weights: { prefix: 0.9, fuzzy: 0 },
}

/** The index options: the build and the browser must agree on them. */
export const INDEX_OPTIONS: Options<SearchDocument> = {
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
  searchOptions: SEARCH_OPTIONS,
}

/**
 * One searchable page. Prerendered into `/search/<lang>/<scope>.json` from `src/lib/server/pages.ts`;
 * a page is ranked as a whole, as Pagefind ranked it, and its sections give the excerpts and the
 * section links.
 */
export type SearchDocument = Val<
  'SearchDocument',
  {
    id: number
    url: string
    page: string
    sections: SearchSection[]
  }
>
export const SearchDocument = Val.companion<SearchDocument>()
  .implCreate((id: number, url: string, page: string, sections: readonly SearchSection[]) => ({
    id,
    url,
    page,
    sections: [...sections],
  }))
  .build()

export type SearchIndexPath = Val<'SearchIndexPath', string>
export const SearchIndexPath = Val.companion<SearchIndexPath>()
  .implAssoc(({ seal }) => ({
    /** The index a page searches: shared documents with the current Server release, or one version. */
    forScope: (lang: string, serverVersion: ServerVersion | undefined): SearchIndexPath =>
      seal(`/search/${lang}/${serverVersion ? `server/${serverVersion}` : 'default'}.json`),
  }))
  .build()

export type ExcerptPart = Val<'ExcerptPart', { text: string; match: boolean }>
export const ExcerptPart = Val.companion<ExcerptPart>()
  .implCreate((text: string, match: boolean) => ({
    text,
    match,
  }))
  .build()

export type Excerpt = Val<'Excerpt', ExcerptPart[]>
export const Excerpt = Val.companion<Excerpt>()
  .implAssoc(({ seal }) => ({
    /** About `EXCERPT_LENGTH` characters of `text` around the first match, the matches marked. */
    around: (text: string, terms: readonly string[]): Excerpt => {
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
      const start = Math.max(0, Math.min(first - EXCERPT_LENGTH / 3, text.length - EXCERPT_LENGTH))
      const window = text.slice(start, start + EXCERPT_LENGTH)
      const prefix = start > 0 ? '… ' : ''
      const suffix = start + EXCERPT_LENGTH < text.length ? ' …' : ''
      if (!pattern) return seal([ExcerptPart.create(`${prefix}${window}${suffix}`, false)])
      const parts: ExcerptPart[] = []
      let at = 0
      for (const found of window.matchAll(pattern)) {
        const index = found.index
        if (index > at) parts.push(ExcerptPart.create(window.slice(at, index), false))
        parts.push(ExcerptPart.create(found[0], true))
        at = index + found[0].length
      }
      if (at < window.length) parts.push(ExcerptPart.create(window.slice(at), false))
      return seal([
        ...(prefix ? [ExcerptPart.create(prefix, false)] : []),
        ...parts,
        ...(suffix ? [ExcerptPart.create(suffix, false)] : []),
      ])
    },
  }))
  .build()

export type SearchHitSection = Val<
  'SearchHitSection',
  {
    url: string
    title: string
    excerpt: Excerpt
  }
>
export const SearchHitSection = Val.companion<SearchHitSection>().build()

export type SearchHit = Val<
  'SearchHit',
  {
    url: string
    title: string
    excerpt: Excerpt
    sections: SearchHitSection[]
  }
>
export const SearchHit = Val.companion<SearchHit>()
  .implAssoc(({ seal }) => ({
    /**
     * A matched page as the results show it: the excerpt of its section with the most matches, and
     * up to three of its other sections with the most matches, in page order.
     */
    fromResult: (result: SearchResult): SearchHit => {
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
      return seal({
        url: String(result['url']),
        title: String(result['page']),
        excerpt: Excerpt.around(best.section.text, result.terms),
        sections: counted
          .filter((entry) => top.has(entry))
          .map(({ section }) =>
            SearchHitSection.seal({
              url: section.url,
              title: section.title,
              excerpt: Excerpt.around(section.text, result.terms),
            }),
          ),
      })
    },
  }))
  .build()

function occurrences(section: SearchSection, pattern: RegExp): number {
  return (`${section.title} ${section.text}`.match(pattern) ?? []).length
}

/** Words as `Intl.Segmenter` finds them, so Japanese, which has no spaces, splits into words too. */
function tokenize(text: string): string[] {
  return Array.from(SEGMENTER.segment(text))
    .filter((segment) => segment.isWordLike)
    .map((segment) => segment.segment)
}
