import { error } from '@sveltejs/kit'
import { DocsPage, DocsPath } from '#lib/server/page-source.js'
import { docsCatalog } from '#lib/server/catalog.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = async () =>
  unwrapResult(await docsCatalog.loadPages()).map((page) => ({
    page: DocsPath.markdownParam(page.value.url),
  }))

export const GET: RequestHandler = async ({ params: { page } }) => {
  const doc = unwrapResult(
    await docsCatalog.findByPathname(unwrapResult(DocsPath.fromMarkdownParam(page))),
  )
  if (!doc) error(404)

  return new Response(unwrapResult(await DocsPage.markdown(doc)), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}
