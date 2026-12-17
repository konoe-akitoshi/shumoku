import { error } from '@sveltejs/kit'
import { langEntries } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// Sends the reader to the Server version this alias names.
export const csr = false

export const entries: EntryGenerator = langEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const { aliases } = await loadServerVersions()
  const version = aliases.latest ?? aliases.beta ?? aliases.next
  if (!version) error(404)
  return { destination: `/${lang}/server/${version}`, version }
}
