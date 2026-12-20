import rehypeShikiFromHighlighter from '@shikijs/rehype/core'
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
import { SearchSection } from './search'

// The languages the documents' code blocks name. A block in any other language (`caddyfile`) or
// in none is set as plain text in the same theme.
const highlighter = createHighlighter({
  themes: ['github-dark'],
  langs: [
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
  ],
  engine: createJavaScriptRegexEngine(),
})

function hastPipeline() {
  return unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkSmartypants)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSlug)
}

const hastProcessor = hastPipeline().freeze()

const processor = highlighter.then((shiki) =>
  hastPipeline()
    .use(rehypeShikiFromHighlighter, shiki, {
      theme: 'github-dark',
      defaultLanguage: 'text',
      fallbackLanguage: 'text',
      addLanguageClass: true,
    })
    .use(rehypeStringify)
    .freeze(),
)

/** A Markdown document as HTML: GitHub Flavored Markdown with typographic quotes. */
export async function renderMarkdown(markdown: string): Promise<string> {
  return String(await (await processor).process(markdown))
}

const skippedTags = new Set(['script', 'style', 'button', 'h1'])
const blockTags = new Set([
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
      skippedTags.has(tag) ||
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
    return blockTags.has(tag)
      ? [
          SearchPiece.Text.create({ text: PieceText.seal(' ') }),
          ...inner,
          SearchPiece.Text.create({ text: PieceText.seal(' ') }),
        ]
      : inner
  })
}

/**
 * Plain-text search sections of a Markdown document, cut at its `h2` and `h3` headings using the
 * same `rehype-slug` pipeline as `renderMarkdown` so every `#id` matches the HTML.
 */
export async function markdownSearchSections(
  markdown: string,
  url: string,
  page: string,
  options: { intro?: string; outro?: string } = {},
): Promise<SearchSection[]> {
  const tree = asRecord(await hastProcessor.run(hastProcessor.parse(markdown)))
  const children = Array.isArray(tree?.['children']) ? tree['children'] : []
  const pieces = collectPieces(children, url)
  const grouped = pieces.reduce<Array<{ url: string; title: string; text: string }>>(
    (all, piece) =>
      SearchPiece.match(piece, {
        Heading: ({ url: headingUrl, title }) => [...all, { url: headingUrl, title, text: '' }],
        Text: ({ text }) => {
          const current = all.at(-1)
          return current ? [...all.slice(0, -1), { ...current, text: current.text + text }] : all
        },
      }),
    [{ url, title: page, text: options.intro ? `${options.intro} ` : '' }],
  )
  const withOutro =
    options.outro && grouped.length > 0
      ? grouped.map((section, index) =>
          index === grouped.length - 1
            ? { ...section, text: `${section.text} ${options.outro}` }
            : section,
        )
      : grouped
  return withOutro
    .map((section) => ({ ...section, text: section.text.replace(/\s+/g, ' ').trim() }))
    .filter((section) => section.text || section.url === url)
    .map((section) => SearchSection.create(section.url, section.title, section.text))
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

/** Resolves root-relative links and attributes in Markdown outside fenced and inline code. */
export function absolutizeMarkdownLinks(markdown: string, origin: string): string {
  const { lines } = markdown.split('\n').reduce<{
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
  )
  return lines.join('\n')
}
