import { MarkdownRenderer } from '#lib/shared/markdown/markdown.ts'

/** The renderer every page shares, so that the highlighter loads once. */
export const markdownRenderer = new MarkdownRenderer()
