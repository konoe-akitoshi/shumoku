import { resolve } from '$app/paths'
import { coreIndexLabels } from '#lib/features/reference/core/core.js'
import { coreReference } from '#lib/server/content.js'
import { DocsLayoutData } from '#lib/server/layout.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = ({ params: { lang } }) => {
  const labels = coreIndexLabels(lang, coreReference.symbols.length)
  return {
    layout: DocsLayoutData.forPage({
      lang,
      title: labels.title,
      description: `${coreReference.symbols.length} functions of ${coreReference.package.name}`,
      pathname: resolve('/[lang=lang]/library/api', { lang }),
    }),
    packageInfo: coreReference.package,
    symbols: coreReference.symbols.map(({ name, summary }) => ({ name, summary })),
  }
}
