import { resolve } from '$app/paths'
import { langs } from '#lib/server/docs.js'
import { loadCliReference } from '#lib/server/model.js'
import { movedPage } from '#lib/server/redirect.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// A page from before the site's current URLs. It sends the reader to the page that replaced it.
export const csr = false

export const entries: EntryGenerator = async () =>
  (await loadCliReference()).commands.flatMap(({ name }) =>
    langs.map((lang) => ({ lang, command: name })),
  )

export const load: PageServerLoad = ({ params: { lang, command } }) =>
  movedPage(
    resolve('/[lang=lang]/cli/commands/[command=html]', { lang, command }),
    `Shumoku CLI · ${command}`,
  )
