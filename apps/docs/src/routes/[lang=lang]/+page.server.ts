import { layoutContext } from '#lib/server/layout.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, pageData } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const { url, text, serverPath } = await pageData(lang)
  return {
    layout: await layoutContext({
      lang,
      title: 'Shumoku',
      description: text.description,
      pathname: url,
    }),
    text,
    serverPath,
  }
}
