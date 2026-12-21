import { error } from '@sveltejs/kit'
import { DocsPage, DocsPath } from '#lib/server/page-source.js'
import { docsPages } from '#lib/server/pages.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = () =>
  docsPages.map((page) => ({
    page: DocsPath.markdownParam(page.value.url),
  }))

export const GET: RequestHandler = async ({ params: { page } }) => {
  const pathname = unwrapResult(DocsPath.fromMarkdownParam(page))
  const doc = docsPages.find(({ value }) => value.url === pathname)
  if (!doc) error(404)

  return new Response(unwrapResult(await DocsPage.markdown(doc)), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}
