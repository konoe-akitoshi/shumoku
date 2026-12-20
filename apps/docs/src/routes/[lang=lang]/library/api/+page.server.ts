import { resolve } from '$app/paths'
import { coreIndexLabels } from '#lib/features/reference/core/core.js'
import { layoutContext } from '#lib/server/layout.js'
import { docsRuntime, unwrapResult } from '#lib/server/runtime.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const model = unwrapResult(await docsRuntime.models.loadCoreReference())
  const labels = coreIndexLabels(lang, model.symbols.length)
  return {
    layout: await layoutContext({
      lang,
      title: labels.title,
      description: `${model.symbols.length} functions of ${model.package.name}`,
      pathname: resolve('/[lang=lang]/library/api', { lang }),
    }),
    packageInfo: model.package,
    symbols: model.symbols.map(({ name, summary }) => ({ name, summary })),
  }
}
