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

const processor = highlighter.then((shiki) =>
  unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkSmartypants)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSlug)
    .use(rehypeShikiFromHighlighter, shiki, {
      theme: 'github-dark',
      defaultLanguage: 'text',
      fallbackLanguage: 'text',
      // The Markdown copies of the pages read the fence's language from this class.
      addLanguageClass: true,
    })
    .use(rehypeStringify)
    .freeze(),
)

/** A Markdown document as HTML: GitHub Flavored Markdown with typographic quotes. */
export async function renderMarkdown(markdown: string): Promise<string> {
  return String(await (await processor).process(markdown))
}
