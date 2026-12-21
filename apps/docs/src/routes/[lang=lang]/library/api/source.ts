import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { coreIndexContent, coreIndexLabels } from '#lib/features/reference/core/core.js'
import { coreReference } from '#lib/server/content.js'
import { langEntries, langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  LlmsScope,
  PageSource,
  PageTitle,
  SearchIndexing,
} from '#lib/server/page-source.js'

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
      Result.sequence(
        langs.map((lang) => {
          const labels = coreIndexLabels(lang, coreReference.symbols.length)
          const title = PageTitle.seal(labels.title)
          if (Result.isFailure(title)) return title

          const url = DocsPath.seal(resolve('/[lang=lang]/library/api', { lang }))
          if (Result.isFailure(url)) return url

          return Result.succeed(
            CoreIndexPage.dyn<DocsPage>(
              CoreIndexPage.seal({
                url: url.value,
                lang,
                title: title.value,
                llmsScope: LlmsScope.Library.create({}),
                search: SearchIndexing.defaultIndexed(title.value),
                server: undefined,
              }),
            ),
          )
        }),
      ),
  }))
  .build()
