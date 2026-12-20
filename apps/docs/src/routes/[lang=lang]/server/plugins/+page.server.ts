import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { selectedServerArtifact } from '#lib/server-version.js'
import { langEntries } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import { movedPage } from '#lib/server/redirect.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// A page from before the site's current URLs. It sends the reader to the page that replaced it.
export const csr = false

export const entries: EntryGenerator = async () =>
  selectedServerArtifact(await loadServerVersions()) ? langEntries() : []

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const artifact = selectedServerArtifact(await loadServerVersions())
  if (!artifact) error(404)
  return movedPage(
    resolve('/[lang=lang]/server/[version=html]/plugins', {
      lang,
      version: artifact.release.version,
    }),
    'Server data sources',
  )
}
