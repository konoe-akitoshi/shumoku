import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { langEntries } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// Sends the reader to the Server version this alias names.
export const csr = false

// Only when a beta release exists.
export const entries: EntryGenerator = async () =>
  (await loadServerVersions()).aliases.beta ? langEntries() : []

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const version = (await loadServerVersions()).aliases.beta
  if (!version) error(404)
  return {
    destination: resolve('/[lang=lang]/server/[version=html]', { lang, version }),
    version,
  }
}
