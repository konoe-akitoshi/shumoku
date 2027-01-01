import { resolve } from '$app/paths'
import { type Dyn, Val } from 'valof'
import type { ReferenceSymbol } from '#lib/domain/reference.ts'
import { Lang } from '#lib/domain/site.ts'
import { coreSymbolContent } from '#lib/features/reference/core/core.ts'
import { coreReference } from '#lib/server/content.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { DocsPage } from '#lib/server/page-source.ts'

export const entries = () =>
  coreReference.symbols.flatMap(({ name }) => Lang.all().map((lang) => ({ lang, symbol: name })))

export function findSymbol(name: string) {
  return coreReference.symbols.find((candidate) => candidate.name === name)
}

type CoreSymbolPage = Val<'CoreSymbolPage', { symbol: ReferenceSymbol }, DocsPage>
const CoreSymbolPage = Val.companion<CoreSymbolPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => coreSymbolContent(page.lang, page.url, coreReference, page.symbol),
  }))
  .build()

export function coreSymbolPages(): Dyn<DocsPage>[] {
  return coreReference.symbols.flatMap((symbol) =>
    Lang.all().map((lang) =>
      CoreSymbolPage.dyn<DocsPage>(
        CoreSymbolPage.seal({
          ...DocsPage.fields({
            lang,
            path: resolve('/[lang=lang]/library/api/[symbol=html]', { lang, symbol: symbol.name }),
            title: symbol.name,
            llmsScope: LlmsScope.Library.create({}),
          }),
          symbol,
        }),
      ),
    ),
  )
}
