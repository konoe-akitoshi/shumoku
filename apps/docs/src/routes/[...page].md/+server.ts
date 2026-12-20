import { error } from '@sveltejs/kit'
import { findDocsPageByPathname, loadDocsPages, pageMarkdown } from '#lib/server/pages.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = async () =>
  (await loadDocsPages()).map((page) => ({ page: page.url.slice(1) }))

export const GET: RequestHandler = async ({ params: { page } }) => {
  const doc = await findDocsPageByPathname(`/${page}`)
  if (!doc) error(404)
  return new Response(await pageMarkdown(doc), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}
