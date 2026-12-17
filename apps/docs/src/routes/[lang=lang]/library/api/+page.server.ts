import { langEntries } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadCoreReference } from '#lib/server/model.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = langEntries

export const load: PageServerLoad = async ({ params: { lang }, url }) => {
  const model = await loadCoreReference()
  return {
    layout: await layoutContext({
      lang,
      title: lang === 'en' ? 'TypeScript API' : 'TypeScript APIリファレンス',
      description: `${model.symbols.length} functions of ${model.package.name}`,
      pathname: url.pathname,
    }),
    packageInfo: model.package,
    symbols: model.symbols.map(({ name, summary }) => ({ name, summary })),
  }
}
