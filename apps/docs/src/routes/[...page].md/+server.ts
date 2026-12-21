import { Result } from '@praha/byethrow'
import { error } from '@sveltejs/kit'
import { DocsPage } from '#lib/server/page-source.js'
import { DocsPath } from '#lib/server/docs-path.js'
import { docsPages } from '#lib/server/pages.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = () =>
  docsPages.map((page) => ({
    page: DocsPath.markdownParam(page.value.url),
  }))

export const GET: RequestHandler = async ({ params: { page } }) => {
  const pathname = Result.unwrap(DocsPath.fromMarkdownParam(page))
  const doc = docsPages.find(({ value }) => value.url === pathname)
  if (!doc) error(404)

  return new Response(Result.unwrap(await DocsPage.markdown(doc)), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}
