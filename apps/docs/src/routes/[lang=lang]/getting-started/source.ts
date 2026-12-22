import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { Lang } from '#lib/domain/site.ts'
import { gettingStartedContent, gettingStartedText } from '#lib/features/landing/landing.ts'
import { serverVersions } from '#lib/server/content.ts'
import { DocsPath } from '#lib/server/docs-path.ts'
import { langEntries } from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'

export const entries = langEntries

export function pageData(lang: Lang) {
  const labels = gettingStartedText(lang)

  return {
    url: resolve('/[lang=lang]/getting-started', { lang }),
    labels,
    serverPath: Result.unwrap(DocsPath.selectedServer(serverVersions, lang)),
  }
}

type GettingStartedPage = Val<'GettingStartedPage', Record<never, never>, DocsPage>
const GettingStartedPage = Val.companion<GettingStartedPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const server = DocsPath.selectedServer(serverVersions, page.lang)
      if (Result.isFailure(server)) return server

      return Result.succeed(
        gettingStartedContent(page.lang, page.url, {
          library: resolve('/[lang=lang]/library', { lang: page.lang }),
          cli: resolve('/[lang=lang]/cli', { lang: page.lang }),
          server: server.value,
        }),
      )
    },
  }))
  .build()

export function gettingStartedPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return Result.sequence(Lang.all(), (lang) =>
    pipe(
      DocsPage.fields({
        lang,
        path: resolve('/[lang=lang]/getting-started', { lang }),
        title: gettingStartedText(lang).title,
        llmsScope: LlmsScope.Overview.create({}),
      }),
      Result.map((fields) => GettingStartedPage.dyn<DocsPage>(GettingStartedPage.seal(fields))),
    ),
  )
}
