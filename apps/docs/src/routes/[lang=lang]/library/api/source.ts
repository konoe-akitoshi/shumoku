import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { coreIndexContent, coreIndexLabels } from '#lib/features/reference/core/core.js'
import { coreReference } from '#lib/server/content.js'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { langEntries, langs } from '#lib/server/docs.js'
import { LlmsScope } from '#lib/server/llms.js'
import { DocsPage, PageSource } from '#lib/server/page-source.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'

export const entries = langEntries

type CoreIndexPage = Val<'CoreIndexPage', Record<never, never>, DocsPage>
const CoreIndexPage = Val.companion<CoreIndexPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) =>
      Result.succeed(
        coreIndexContent(page.lang, page.url, coreReference, (symbol) =>
          resolve('/[lang=lang]/library/api/[symbol=html]', { lang: page.lang, symbol }),
        ),
      ),
  }))
  .build()

type CoreIndexPageSource = Val<'CoreIndexPageSource', Record<never, never>, PageSource>
export const CoreIndexPageSource = Val.companion<CoreIndexPageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(langs, (lang) => {
        const labels = coreIndexLabels(lang, coreReference.symbols.length)
        return pipe(
          Result.sequence({
            title: PageTitle.seal(labels.title),
            url: DocsPath.seal(resolve('/[lang=lang]/library/api', { lang })),
          }),
          Result.map(({ title, url }) =>
            CoreIndexPage.dyn<DocsPage>(
              CoreIndexPage.seal({
                url,
                lang,
                title,
                llmsScope: LlmsScope.Library.create({}),
                search: SearchIndexing.defaultIndexed(title),
                server: undefined,
              }),
            ),
          ),
        )
      }),
  }))
  .build()
