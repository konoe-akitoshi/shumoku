import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { selectedServerArtifact } from '#lib/server-version.js'
import { langEntries } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// Sends the reader to the Server version this alias names.
export const csr = false

export const entries: EntryGenerator = langEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const artifact = selectedServerArtifact(await loadServerVersions())
  if (!artifact) error(404)
  const version = artifact.release.version
  return {
    destination: resolve('/[lang=lang]/server/[version=html]', { lang, version }),
    version,
  }
}
