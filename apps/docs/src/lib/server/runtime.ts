import { Result } from '@praha/byethrow'
import { DocsModelStore } from '#lib/server/model.js'
import { createPageSources, DocsCatalog } from '#lib/server/pages.js'
import { MarkdownRenderer } from '#lib/shared/markdown/markdown.js'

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

/** Unwraps a Result at SvelteKit or script boundaries, throwing the typed domain error on failure. */
export function unwrapResult<T>(result: Result.Result<T, unknown>): T {
  if (Result.isFailure(result)) throw result.error

  return result.value
}
