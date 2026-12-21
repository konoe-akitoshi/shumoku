import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { coreReference } from '#lib/server/content.js'
import { DocsLayoutData } from '#lib/server/layout.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, findSymbol } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = ({ params: { lang, symbol: name } }) => {
  const symbol = findSymbol(name)
  if (!symbol) error(404)
  return {
    layout: DocsLayoutData.forPage({
      lang,
      title: symbol.name,
      description: symbol.summary,
      pathname: resolve('/[lang=lang]/library/api/[symbol=html]', { lang, symbol: name }),
      sourceUrl: symbol.source.url,
    }),
    symbol,
    packageName: coreReference.package.name,
    packageVersion: coreReference.package.version,
  }
}
