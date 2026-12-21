import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { coreSymbolContent } from '#lib/features/reference/core/core.js'
import { langs } from '#lib/server/docs.js'
import { docsModels } from '#lib/server/instances.js'
import {
  DocsPage,
  DocsPath,
  DocsResourceNotFoundError,
  LlmsScope,
  PageSource,
  PageTitle,
  SearchIndexing,
} from '#lib/server/page-source.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'

export const entries = async () =>
  unwrapResult(await docsModels.loadCoreReference()).symbols.flatMap(({ name }) =>
    langs.map((lang) => ({ lang, symbol: name })),
  )

export async function findSymbol(name: string) {
  const core = unwrapResult(await docsModels.loadCoreReference())
  const symbol = core.symbols.find((candidate) => candidate.name === name)

  return symbol ? { core, symbol } : undefined
}

type CoreSymbolName = Val<'CoreSymbolName', string>
const CoreSymbolName = Val.companion<CoreSymbolName>().build()

type CoreSymbolPage = Val<'CoreSymbolPage', { symbolName: CoreSymbolName }, DocsPage>
const CoreSymbolPage = Val.companion<CoreSymbolPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const core = await docsModels.loadCoreReference()
      if (Result.isFailure(core)) return core

      const symbol = core.value.symbols.find(({ name }) => name === page.symbolName)
      if (!symbol) {
        return Result.fail(
          new DocsResourceNotFoundError({ kind: 'Core API symbol', id: page.symbolName }),
        )
      }

      return Result.succeed(coreSymbolContent(page.lang, page.url, core.value, symbol))
    },
  }))
  .build()

type CoreSymbolPageSource = Val<'CoreSymbolPageSource', Record<never, never>, PageSource>
export const CoreSymbolPageSource = Val.companion<CoreSymbolPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const core = await docsModels.loadCoreReference()
      if (Result.isFailure(core)) return core

      return Result.sequence(
        core.value.symbols.flatMap((symbol) =>
          langs.map((lang) => {
            const title = PageTitle.seal(symbol.name)
            if (Result.isFailure(title)) return title

            const url = DocsPath.seal(
              resolve('/[lang=lang]/library/api/[symbol=html]', { lang, symbol: symbol.name }),
            )
            if (Result.isFailure(url)) return url

            return Result.succeed(
              CoreSymbolPage.dyn<DocsPage>(
                CoreSymbolPage.seal({
                  url: url.value,
                  lang,
                  title: title.value,
                  llmsScope: LlmsScope.Library.create({}),
                  search: SearchIndexing.defaultIndexed(title.value),
                  server: undefined,
                  symbolName: CoreSymbolName.seal(symbol.name),
                }),
              ),
            )
          }),
        ),
      )
    },
  }))
  .build()
