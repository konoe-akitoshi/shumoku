import { resolve } from '$app/paths'
import { coreSymbolContent } from '#lib/reference.js'
import { langs } from '#lib/server/docs.js'
import { loadCoreReference } from '#lib/server/model.js'
import type { DocsPage } from '#lib/server/page-source.js'
import retired from '../../../../../../retired-api-symbols.json' with { type: 'json' }

// Symbols from before the reference covered only `@shumoku/renderer/static` redirect to the index.
export async function retiredSymbols(): Promise<string[]> {
  const live = new Set((await loadCoreReference()).symbols.map(({ name }) => name))
  return retired.symbols.filter((name) => !live.has(name))
}

export const entries = async () =>
  [
    ...(await loadCoreReference()).symbols.map(({ name }) => name),
    ...(await retiredSymbols()),
  ].flatMap((symbol) => langs.map((lang) => ({ lang, symbol })))

export async function findSymbol(name: string) {
  const core = await loadCoreReference()
  const symbol = core.symbols.find((candidate) => candidate.name === name)
  return symbol ? { core, symbol } : undefined
}

export async function pages(): Promise<DocsPage[]> {
  const core = await loadCoreReference()
  return core.symbols.flatMap((symbol) =>
    langs.map((lang) => {
      const url = resolve('/[lang=lang]/library/api/[symbol=html]', { lang, symbol: symbol.name })
      return {
        url,
        lang,
        title: symbol.name,
        llmsScope: 'library',
        searchable: true,
        searchScope: 'default',
        content: () => coreSymbolContent(lang, url, core, symbol),
      }
    }),
  )
}
