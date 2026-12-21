import { error } from '@sveltejs/kit'
import { docsCatalog } from '#lib/server/catalog.js'
import { langEntries } from '#lib/server/docs.js'
import { SearchIndexing } from '#lib/server/page-source.js'
import { buildSearchIndex } from '#lib/server/pages.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = langEntries

export const GET: RequestHandler = async ({ params: { lang } }) => {
  const members = unwrapResult(await docsCatalog.loadPages()).filter(
    (page) => page.value.lang === lang && SearchIndexing.isDefault(page.value.search),
  )
  if (members.length === 0) error(404)

  return new Response(unwrapResult(await buildSearchIndex(members)), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}
