import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { coreSymbolContent } from '#lib/features/reference/core/core.js'
import { coreReference } from '#lib/server/content.js'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { langs } from '#lib/server/docs.js'
import { LlmsScope } from '#lib/server/llms.js'
import { DocsPage, DocsResourceNotFoundError, PageSource } from '#lib/server/page-source.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'

export const entries = () =>
  coreReference.symbols.flatMap(({ name }) => langs.map((lang) => ({ lang, symbol: name })))

export function findSymbol(name: string) {
  return coreReference.symbols.find((candidate) => candidate.name === name)
}

type CoreSymbolName = Val<'CoreSymbolName', string>
const CoreSymbolName = Val.companion<CoreSymbolName>().build()

type CoreSymbolPage = Val<'CoreSymbolPage', { symbolName: CoreSymbolName }, DocsPage>
const CoreSymbolPage = Val.companion<CoreSymbolPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const symbol = coreReference.symbols.find(({ name }) => name === page.symbolName)
      if (!symbol) {
        return Result.fail(
          new DocsResourceNotFoundError({ kind: 'Core API symbol', id: page.symbolName }),
        )
      }

      return Result.succeed(coreSymbolContent(page.lang, page.url, coreReference, symbol))
    },
  }))
  .build()

type CoreSymbolPageSource = Val<'CoreSymbolPageSource', Record<never, never>, PageSource>
export const CoreSymbolPageSource = Val.companion<CoreSymbolPageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(
        coreReference.symbols.flatMap((symbol) =>
          langs.map((lang) => {
            return pipe(
              Result.sequence({
                title: PageTitle.seal(symbol.name),
                url: DocsPath.seal(
                  resolve('/[lang=lang]/library/api/[symbol=html]', { lang, symbol: symbol.name }),
                ),
              }),
              Result.map(({ title, url }) =>
                CoreSymbolPage.dyn<DocsPage>(
                  CoreSymbolPage.seal({
                    url,
                    lang,
                    title,
                    llmsScope: LlmsScope.Library.create({}),
                    search: SearchIndexing.defaultIndexed(title),
                    server: undefined,
                    symbolName: CoreSymbolName.seal(symbol.name),
                  }),
                ),
              ),
            )
          }),
        ),
      ),
  }))
  .build()
