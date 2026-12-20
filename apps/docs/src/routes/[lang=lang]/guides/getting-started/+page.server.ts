import { resolve } from '$app/paths'
import { langEntries } from '#lib/server/docs.js'
import { movedPage } from '#lib/server/redirect.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// A page from before the site's current URLs. It sends the reader to the page that replaced it.
export const csr = false

export const entries: EntryGenerator = langEntries

export const load: PageServerLoad = ({ params: { lang } }) =>
  movedPage(
    resolve('/[lang=lang]/getting-started', { lang }),
    lang === 'ja' ? 'はじめに' : 'Getting started',
  )
