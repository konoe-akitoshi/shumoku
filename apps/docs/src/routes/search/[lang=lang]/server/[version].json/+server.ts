import { error } from '@sveltejs/kit'
import { buildSearchIndex, loadDocsPages } from '#lib/server/pages.js'
import { versionEntries } from '#lib/server/server-docs.js'
import type { EntryGenerator, RequestHandler } from './$types'

export const prerender = true

export const entries: EntryGenerator = versionEntries

export const GET: RequestHandler = async ({ params: { lang, version } }) => {
  const members = (await loadDocsPages()).filter(
    (page) => page.lang === lang && page.searchable && page.server?.version === version,
  )
  if (members.length === 0) error(404)
  return new Response(await buildSearchIndex(members), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}
