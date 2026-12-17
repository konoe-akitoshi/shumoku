import { load } from 'cheerio'
import type { SearchSection } from '../../src/lib/search'

const skipped = new Set(['script', 'style', 'button', 'h1'])
const blocks = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'br',
  'dd',
  'details',
  'div',
  'dl',
  'dt',
  'figcaption',
  'figure',
  'footer',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'summary',
  'table',
  'td',
  'th',
  'tr',
  'ul',
])

export interface SearchPage {
  lang: string
  /** `default`, `archive` or `prerelease` (`layoutContext`'s `searchScope`). */
  scope: string
  /** The Server documentation version the page belongs to. */
  version: string | undefined
  url: string
  page: string
  sections: SearchSection[]
}

/** A built page's searchable text, cut at its `h2` and `h3` headings. */
export function searchPage(html: string): SearchPage | undefined {
  const $ = load(html)
  if ($('meta[name="robots"]').attr('content')?.includes('noindex')) return undefined
  const main = $('main[data-docs-body]')
  const scope = main.attr('data-search-scope')
  const canonical = $('link[rel="canonical"]').attr('href')
  if (!main.length || !scope || !canonical) return undefined
  const url = new URL(canonical).pathname
  const page = main.find('h1').first().text().trim() || $('title').text()

  type Piece = { heading: { url: string; title: string } } | { text: string }
  // The text in document order, with a piece for each heading that starts a section.
  const pieces = (nodes: ReturnType<typeof main.contents>): Piece[] =>
    nodes.toArray().flatMap((node): Piece[] => {
      if (node.type === 'text') return [{ text: node.data }]
      if (node.type !== 'tag') return []
      const element = $(node)
      if (
        skipped.has(node.name) ||
        element.attr('aria-hidden') === 'true' ||
        element.attr('data-machine-ignore') !== undefined
      )
        return []
      const id = element.attr('id')
      if ((node.name === 'h2' || node.name === 'h3') && id)
        return [{ heading: { url: `${url}#${id}`, title: element.text().trim() } }]
      // A block boundary separates words that the markup does not space.
      return blocks.has(node.name)
        ? [{ text: ' ' }, ...pieces(element.contents()), { text: ' ' }]
        : pieces(element.contents())
    })

  const sections = pieces(main.contents()).reduce<SearchPage['sections']>(
    (all, piece) => {
      if ('heading' in piece) return [...all, { ...piece.heading, text: '' }]
      const current = all.at(-1)
      return current ? [...all.slice(0, -1), { ...current, text: current.text + piece.text }] : all
    },
    [{ url, title: page, text: '' }],
  )

  return {
    lang: $('html').attr('lang') ?? 'en',
    scope,
    version: main.attr('data-docs-version'),
    url,
    page,
    sections: sections
      .map((section) => ({ ...section, text: section.text.replace(/\s+/g, ' ').trim() }))
      .filter((section) => section.text || section.url === url),
  }
}
