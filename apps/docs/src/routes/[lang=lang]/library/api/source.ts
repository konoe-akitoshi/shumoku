import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { Lang } from '#lib/domain/site.ts'
import { coreIndexContent, coreIndexLabels } from '#lib/features/reference/core/core.ts'
import { coreReference } from '#lib/server/content.ts'
import { langEntries } from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'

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

export function coreIndexPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return Result.sequence(Lang.all(), (lang) =>
    pipe(
      DocsPage.fields({
        lang,
        path: resolve('/[lang=lang]/library/api', { lang }),
        title: coreIndexLabels(lang, coreReference.symbols.length).title,
        llmsScope: LlmsScope.Library.create({}),
      }),
      Result.map((fields) => CoreIndexPage.dyn<DocsPage>(CoreIndexPage.seal(fields))),
    ),
  )
}
