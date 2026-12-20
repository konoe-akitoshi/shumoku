import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { layoutContext } from '#lib/server/layout.js'
import { movedPage } from '#lib/server/redirect.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, findSymbol, retiredSymbols } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, symbol: name } }) => {
  const found = await findSymbol(name)
  if (!found) {
    if (!(await retiredSymbols()).includes(name)) error(404)
    return { retired: movedPage(resolve('/[lang=lang]/library/api', { lang }), name) }
  }
  return {
    retired: undefined,
    layout: await layoutContext({
      lang,
      title: found.symbol.name,
      description: found.symbol.summary,
      pathname: resolve('/[lang=lang]/library/api/[symbol=html]', { lang, symbol: name }),
      sourceUrl: found.symbol.source.url,
    }),
    symbol: found.symbol,
    packageName: found.core.package.name,
    packageVersion: found.core.package.version,
  }
}
