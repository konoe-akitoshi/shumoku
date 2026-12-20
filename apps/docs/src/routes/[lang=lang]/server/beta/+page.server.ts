import { error } from '@sveltejs/kit'
import { findRedirectEntry, routeEntries } from '#lib/server/pages.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// Sends the reader to the Server version this alias names.
export const csr = false

// Only when a beta release exists, as today.
export const entries: EntryGenerator = () => routeEntries('/[lang=lang]/server/beta')

export const load: PageServerLoad = async ({ params }) => {
  const entry = await findRedirectEntry('/[lang=lang]/server/beta', params)
  if (!entry?.version) error(404)
  return { destination: entry.destination, version: entry.version }
}
