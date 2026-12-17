import { error } from '@sveltejs/kit'
import { langs } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadCoreReference } from '#lib/server/model.js'
import { movedPage } from '#lib/server/redirect.js'
import retired from '../../../../../../retired-api-symbols.json' with { type: 'json' }
import type { EntryGenerator, PageServerLoad } from './$types'

// The pages of the @shumoku/core functions, from before the reference covered only what
// @shumoku/renderer/static exports. They send a reader to the index.
async function retiredSymbols(): Promise<string[]> {
  const names = new Set((await loadCoreReference()).symbols.map(({ name }) => name))
  return retired.symbols.filter((name) => !names.has(name))
}

export const entries: EntryGenerator = async () =>
  [
    ...(await loadCoreReference()).symbols.map(({ name }) => name),
    ...(await retiredSymbols()),
  ].flatMap((symbol) => langs.map((lang) => ({ lang, symbol })))

export const load: PageServerLoad = async ({ params: { lang, symbol: name }, url }) => {
  const model = await loadCoreReference()
  const symbol = model.symbols.find((candidate) => candidate.name === name)
  if (!symbol) {
    if (!(await retiredSymbols()).includes(name)) error(404)
    return { retired: movedPage(`/${lang}/library/api`, name) }
  }
  return {
    retired: undefined,
    layout: await layoutContext({
      lang,
      title: symbol.name,
      description: symbol.summary,
      pathname: url.pathname,
      sourceUrl: symbol.source.url,
    }),
    symbol,
    packageName: model.package.name,
    packageVersion: model.package.version,
  }
}
