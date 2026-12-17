import { selectedServerArtifact, serverVersionPath } from '#lib/server-version.js'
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

export const load: PageServerLoad = async ({ params: { lang, plugin } }) =>
  movedPage(
    `${serverVersionPath(await loadServerVersions(), lang)}/plugins/${plugin}`,
    `Server data source · ${plugin}`,
  )
