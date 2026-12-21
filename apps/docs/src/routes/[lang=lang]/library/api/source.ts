import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { coreIndexContent, coreIndexLabels } from '#lib/features/reference/core/core.js'
import { langEntries, langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  LlmsScope,
  PageSource,
  PageTitle,
  SearchIndexing,
} from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'

export const entries = langEntries

type CoreIndexPage = Val<'CoreIndexPage', Record<never, never>, DocsPage>
const CoreIndexPage = Val.companion<CoreIndexPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const core = await docsRuntime.models.loadCoreReference()
      if (Result.isFailure(core)) return core

      return Result.succeed(
        coreIndexContent(page.lang, page.url, core.value, (symbol) =>
          resolve('/[lang=lang]/library/api/[symbol=html]', { lang: page.lang, symbol }),
        ),
      )
    },
  }))
  .build()

type CoreIndexPageSource = Val<'CoreIndexPageSource', Record<never, never>, PageSource>
export const CoreIndexPageSource = Val.companion<CoreIndexPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const core = await docsRuntime.models.loadCoreReference()
      if (Result.isFailure(core)) return core

      return Result.sequence(
        langs.map((lang) => {
          const labels = coreIndexLabels(lang, core.value.symbols.length)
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
      )
    },
  }))
  .build()
