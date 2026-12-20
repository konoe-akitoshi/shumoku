import { resolve } from '$app/paths'
import { langs } from '#lib/server/docs.js'
import { loadCoreReference } from '#lib/server/model.js'
import { movedPage } from '#lib/server/redirect.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// A page from before the site's current URLs. It sends the reader to the page that replaced it.
export const csr = false

export const entries: EntryGenerator = async () =>
  (await loadCoreReference()).symbols.flatMap(({ name }) =>
    langs.map((lang) => ({ lang, symbol: name })),
  )

export const load: PageServerLoad = ({ params: { lang, symbol } }) =>
  movedPage(
    resolve('/[lang=lang]/library/api/[symbol=html]', { lang, symbol }),
    `TypeScript API · ${symbol}`,
  )
