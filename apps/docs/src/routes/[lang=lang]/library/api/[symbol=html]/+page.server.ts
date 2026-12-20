import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { layoutContext } from '#lib/server/layout.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, findSymbol } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, symbol: name } }) => {
  const found = await findSymbol(name)
  if (!found) error(404)
  return {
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
