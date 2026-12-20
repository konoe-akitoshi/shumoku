import { error } from '@sveltejs/kit'
import { langEntries } from '#lib/server/docs.js'
import { SearchIndexing } from '#lib/server/page-source.js'
import { buildSearchIndex, loadDocsPages } from '#lib/server/pages.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = langEntries

export const GET: RequestHandler = async ({ params: { lang } }) => {
  const members = (await loadDocsPages()).filter(
    (page) => page.value.lang === lang && SearchIndexing.isDefault(page.value.search),
  )
  if (members.length === 0) error(404)
  return new Response(await buildSearchIndex(members), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}
