import { DocsLayoutData } from '#lib/server/layout.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, pageData } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = ({ params: { lang } }) => {
  const { url, text, serverPath } = pageData(lang)
  return {
    layout: DocsLayoutData.forPage({
      lang,
      title: 'Shumoku',
      description: text.description,
      pathname: url,
    }),
    text,
    serverPath,
  }
}
