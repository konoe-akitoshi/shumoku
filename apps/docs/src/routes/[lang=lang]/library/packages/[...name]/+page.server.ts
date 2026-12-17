import { langs } from '#lib/server/docs.js'
import { movedPage } from '#lib/server/redirect.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// The package pages from before the library was published as `@shumoku/renderer` alone. The
// overview is the renderer's README, which lists what replaced each package.
const retired = [
  '',
  'core',
  'catalog',
  'plugin-sdk',
  'renderer',
  'renderer-svg',
  'renderer-html',
  'renderer-png',
]

// A page from before the site's current URLs. It sends the reader to the page that replaced it.
export const csr = false

export const entries: EntryGenerator = () =>
  retired.flatMap((name) => langs.map((lang) => ({ lang, name })))

export const load: PageServerLoad = ({ params: { lang } }) =>
  movedPage(`/${lang}/library`, 'Shumoku library')
