import { MarkdownRenderer } from '#lib/markdown.js'
import { DocsModelStore } from '#lib/server/model.js'
import { createPageSources, DocsCatalog } from '#lib/server/pages.js'

/** Single composition root for stateful server services during SvelteKit builds and requests. */
export class DocsRuntime {
  readonly markdown: MarkdownRenderer
  readonly models: DocsModelStore
  readonly catalog: DocsCatalog

  constructor(options: { repoRoot?: string } = {}) {
    this.markdown = new MarkdownRenderer()
    this.models = new DocsModelStore(options.repoRoot)
    this.catalog = new DocsCatalog(createPageSources())
  }
}

export const docsRuntime = new DocsRuntime()
