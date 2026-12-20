import { resolve } from '$app/paths'
import { selectedServerArtifact } from '#lib/server-version.js'
import { langs } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import { movedPage } from '#lib/server/redirect.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// A page from before the site's current URLs. It sends the reader to the page that replaced it.
export const csr = false

export const entries: EntryGenerator = async () =>
  (selectedServerArtifact(await loadServerVersions())?.references.api.operations ?? []).flatMap(
    (item) => langs.map((lang) => ({ lang, operation: item.id })),
  )

export const load: PageServerLoad = ({ params: { lang, operation } }) =>
  movedPage(
    resolve('/[lang=lang]/server/api/[operation]', { lang, operation }),
    `Server API · ${operation}`,
  )
