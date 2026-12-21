import { Result } from '@praha/byethrow'
import { error } from '@sveltejs/kit'
import { langEntries } from '#lib/server/docs.js'
import { docsPages, buildSearchIndex } from '#lib/server/pages.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = langEntries

export const GET: RequestHandler = async ({ params: { lang } }) => {
  const members = docsPages.filter(
    (page) => page.value.lang === lang && SearchIndexing.isDefault(page.value.search),
  )
  if (members.length === 0) error(404)

  return new Response(Result.unwrap(await buildSearchIndex(members)), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}
