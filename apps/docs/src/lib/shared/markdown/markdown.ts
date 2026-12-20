import rehypeShikiFromHighlighter from '@shikijs/rehype/core'
import { flow, pipe } from '@shumoku/utils'
import rehypeRaw from 'rehype-raw'
import rehypeSlug from 'rehype-slug'
import rehypeStringify from 'rehype-stringify'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import remarkSmartypants from 'remark-smartypants'
import { createHighlighter } from 'shiki'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import { unified } from 'unified'
import { Enum, Val } from 'valof'
import { SearchSection } from '#lib/features/search/search.js'

// The languages the documents' code blocks name. A block in any other language (`caddyfile`) or
// in none is set as plain text in the same theme.
const SHIKI_LANGUAGES = [
  'bash',
  'css',
  'html',
  'http',
  'javascript',
  'json',
  'mermaid',
  'nginx',
  'typescript',
  'yaml',
] as const

const SKIPPED_TAGS = new Set(['script', 'style', 'button', 'h1'])
const BLOCK_TAGS = new Set([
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

type HeadingUrl = Val<'HeadingUrl', string>
const HeadingUrl = Val.companion<HeadingUrl>().build()

type HeadingTitle = Val<'HeadingTitle', string>
const HeadingTitle = Val.companion<HeadingTitle>().build()

type PieceText = Val<'PieceText', string>
const PieceText = Val.companion<PieceText>().build()

type SearchPiece = Enum<
  'SearchPiece',
  {
    Heading: { url: HeadingUrl; title: HeadingTitle }
    Text: { text: PieceText }
  }
>
const SearchPiece = Enum.companion<SearchPiece>().build()

/** Stateful Markdown renderer owning the Shiki highlighter and unified processors. */
export class MarkdownRenderer {
  #hastProcessor = createHastPipeline().freeze()
  #processor: ReturnType<typeof createHtmlProcessor> | undefined

  /** A Markdown document as HTML: GitHub Flavored Markdown with typographic quotes. */
  render(markdown: string): Promise<string> {
    this.#processor ??= createHtmlProcessor()

    return flow(this.#processor, (processor) => processor.process(markdown), String)
  }

  /**
   * Plain-text search sections of a Markdown document, cut at its `h2` and `h3` headings using the
   * same `rehype-slug` pipeline as {@link render} so every `#id` matches the HTML.
   */
  searchSections(
    markdown: string,
    url: string,
    page: string,
    options: { intro?: string; outro?: string } = {},
  ): Promise<SearchSection[]> {
    return flow(
      this.#hastProcessor.parse(markdown),
      (parsed) => this.#hastProcessor.run(parsed),
      (tree) => asRecord(tree),
      (tree) => (Array.isArray(tree?.['children']) ? tree['children'] : []),
      (children) => collectPieces(children, url),
      (pieces) => groupPieces(pieces, url, page, options.intro),
      (grouped) => appendOutro(grouped, options.outro),
      (sections) =>
        sections
          .map((section) => ({ ...section, text: section.text.replace(/\s+/g, ' ').trim() }))
          .filter((section) => section.text || section.url === url)
          .map((section) => SearchSection.create(section.url, section.title, section.text)),
    )
  }
}

/** Resolves root-relative links and attributes in Markdown outside fenced and inline code. */
export function absolutizeMarkdownLinks(markdown: string, origin: string): string {
  return pipe(
    markdown.split('\n'),
    (lines) =>
      lines.reduce<{
        fence: { char: string; length: number } | undefined
        lines: string[]
      }>(
        (state, line) => {
          const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
          if (!state.fence && marker) {
            return {
              fence: { char: marker[0] ?? '`', length: marker.length },
              lines: [...state.lines, line],
            }
          }
          if (state.fence && isClosingFence(line, state.fence)) {
            return { fence: undefined, lines: [...state.lines, line] }
          }
          const nextLine = state.fence ? line : rewriteInlineOutsideCode(line, origin)
          return { fence: state.fence, lines: [...state.lines, nextLine] }
        },
        { fence: undefined, lines: [] },
      ),
    ({ lines }) => lines.join('\n'),
  )
}

function createHastPipeline() {
  return unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkSmartypants)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSlug)
}

function createHtmlProcessor() {
  return flow(
    createHighlighter({
      themes: ['github-dark'],
      langs: [...SHIKI_LANGUAGES],
      engine: createJavaScriptRegexEngine(),
    }),
    (shiki) =>
      createHastPipeline()
        .use(rehypeShikiFromHighlighter, shiki, {
          theme: 'github-dark',
          defaultLanguage: 'text',
          fallbackLanguage: 'text',
          addLanguageClass: true,
        })
        .use(rehypeStringify)
        .freeze(),
  )
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

function nodeText(node: unknown): string {
  const record = asRecord(node)
  if (!record) return ''
  if (record['type'] === 'text') return typeof record['value'] === 'string' ? record['value'] : ''

  const children = record['children']

  return Array.isArray(children) ? children.map(nodeText).join('') : ''
}

function collectPieces(nodes: readonly unknown[], url: string): SearchPiece[] {
  return nodes.flatMap((node): SearchPiece[] => {
    const record = asRecord(node)
    if (!record) return []
    if (record['type'] === 'text') {
      const value = typeof record['value'] === 'string' ? record['value'] : ''
      return [SearchPiece.Text.create({ text: PieceText.seal(value) })]
    }
    const tagName = record['tagName']
    if (record['type'] !== 'element' || typeof tagName !== 'string') return []

    const tag = tagName.toLowerCase()
    const properties = asRecord(record['properties'])
    if (
      SKIPPED_TAGS.has(tag) ||
      properties?.['ariaHidden'] === 'true' ||
      properties?.['aria-hidden'] === 'true'
    ) {
      return []
    }

    const rawId = properties?.['id']
    const id = typeof rawId === 'string' && rawId ? rawId : undefined
    if ((tag === 'h2' || tag === 'h3') && id) {
      return [
        SearchPiece.Heading.create({
          url: HeadingUrl.seal(`${url}#${id}`),
          title: HeadingTitle.seal(nodeText(node).trim()),
        }),
      ]
    }

    const children = Array.isArray(record['children']) ? record['children'] : []
    const inner = collectPieces(children, url)

    // A block boundary separates words that the markup does not space.
    return BLOCK_TAGS.has(tag)
      ? [
          SearchPiece.Text.create({ text: PieceText.seal(' ') }),
          ...inner,
          SearchPiece.Text.create({ text: PieceText.seal(' ') }),
        ]
      : inner
  })
}

function groupPieces(
  pieces: readonly SearchPiece[],
  url: string,
  page: string,
  intro: string | undefined,
): Array<{ url: string; title: string; text: string }> {
  return pieces.reduce<Array<{ url: string; title: string; text: string }>>(
    (all, piece) =>
      SearchPiece.match(piece, {
        Heading: ({ url: headingUrl, title }) => [...all, { url: headingUrl, title, text: '' }],
        Text: ({ text }) => {
          const current = all.at(-1)
          return current ? [...all.slice(0, -1), { ...current, text: current.text + text }] : all
        },
      }),
    [{ url, title: page, text: intro ? `${intro} ` : '' }],
  )
}

function appendOutro(
  sections: Array<{ url: string; title: string; text: string }>,
  outro: string | undefined,
): Array<{ url: string; title: string; text: string }> {
  if (!outro || sections.length === 0) return sections

  return sections.map((section, index) =>
    index === sections.length - 1 ? { ...section, text: `${section.text} ${outro}` } : section,
  )
}

function rewriteInlineOutsideCode(line: string, origin: string): string {
  // Preserve inline code spans so examples like `[a](/b)` stay untouched.
  return line
    .split(/(`[^`]+`)/g)
    .map((segment, index) =>
      index % 2 === 1
        ? segment
        : segment
            .replace(/\]\((\/(?!\/)[^)\s]+)/g, `](${origin}$1`)
            .replace(/\b(href|src)="(\/(?!\/)[^"]+)"/g, `$1="${origin}$2"`),
    )
    .join('')
}

function isClosingFence(line: string, fence: { char: string; length: number }): boolean {
  const trimmed = line.replace(/^ {0,3}/, '').trimEnd()

  return trimmed.length >= fence.length && [...trimmed].every((ch) => ch === fence.char)
}
