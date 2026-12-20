import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { selectedServerArtifact } from '#lib/server-version.js'
import { langs } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import { movedPage } from '#lib/server/redirect.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// A page from before the site's current URLs. It sends the reader to the page that replaced it.
export const csr = false

export const entries: EntryGenerator = async () =>
  (selectedServerArtifact(await loadServerVersions())?.references.plugins.plugins ?? []).flatMap(
    (item) => langs.map((lang) => ({ lang, plugin: item.type })),
  )

export const load: PageServerLoad = async ({ params: { lang, plugin } }) => {
  const artifact = selectedServerArtifact(await loadServerVersions())
  if (!artifact) error(404)
  return movedPage(
    resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', {
      lang,
      version: artifact.release.version,
      plugin,
    }),
    `Server data source · ${plugin}`,
  )
}
