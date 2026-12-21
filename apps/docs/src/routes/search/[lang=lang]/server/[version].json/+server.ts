import { Result } from '@praha/byethrow'
import { error } from '@sveltejs/kit'
import { SearchIndexing } from '#lib/server/page-source.js'
import { docsPages } from '#lib/server/pages.js'
import { buildSearchIndex } from '#lib/server/pages.js'
import { versionEntries } from '#lib/server/server-docs.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = versionEntries

export const GET: RequestHandler = async ({ params: { lang, version } }) => {
  const members = docsPages.filter(
    (page) =>
      page.value.lang === lang &&
      SearchIndexing.isIndexed(page.value.search) &&
      page.value.server?.version === version,
  )
  if (members.length === 0) error(404)

  return new Response(Result.unwrap(await buildSearchIndex(members)), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}
