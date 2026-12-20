import { layoutContext } from '#lib/server/layout.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, pageData } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const { url, labels, serverPath } = await pageData(lang)
  return {
    layout: await layoutContext({
      lang,
      title: labels.title,
      description: labels.description,
      pathname: url,
    }),
    labels,
    serverPath,
  }
}
