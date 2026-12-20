import { error } from '@sveltejs/kit'
import { findRedirectEntry, routeEntries } from '#lib/server/pages.js'
import { movedPage } from '#lib/server/redirect.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// A page from before the site's current URLs. It sends the reader to the page that replaced it.
export const csr = false

export const entries: EntryGenerator = () =>
  routeEntries('/[lang=lang]/reference/server/[operation]')

export const load: PageServerLoad = async ({ params }) => {
  const entry = await findRedirectEntry('/[lang=lang]/reference/server/[operation]', params)
  if (!entry) error(404)
  return movedPage(entry.destination, entry.label)
}
