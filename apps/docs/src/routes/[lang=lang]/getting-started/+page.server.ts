import { DocsLayoutData } from '#lib/server/layout.ts'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, pageData } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = ({ params: { lang } }) => {
  const { url, labels, serverPath } = pageData(lang)
  return {
    layout: DocsLayoutData.forPage({
      lang,
      title: labels.title,
      description: labels.description,
      pathname: url,
    }),
    labels,
    serverPath,
  }
}
