import { error } from '@sveltejs/kit'
import { DocsPage, DocsPath } from '#lib/server/page-source.js'
import { docsRuntime, unwrapResult } from '#lib/server/runtime.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = async () =>
  unwrapResult(await docsRuntime.catalog.loadPages()).map((page) => ({
    page: DocsPath.markdownParam(page.value.url),
  }))

export const GET: RequestHandler = async ({ params: { page } }) => {
  const doc = unwrapResult(
    await docsRuntime.catalog.findByPathname(unwrapResult(DocsPath.fromMarkdownParam(page))),
  )
  if (!doc) error(404)

  return new Response(unwrapResult(await DocsPage.markdown(doc)), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}
