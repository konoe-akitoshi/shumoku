import { DocsModelStore } from '#lib/server/model.js'
import { MarkdownRenderer } from '#lib/shared/markdown/markdown.js'

// The page sources import these, so nothing here may import a page source: `catalog.ts` holds the
// instance that needs them.

/** The models read once per build and shared by every page. */
export const docsModels = new DocsModelStore()

export const markdownRenderer = new MarkdownRenderer()
