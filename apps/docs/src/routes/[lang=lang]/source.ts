import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { Lang, SITE_NAME } from '#lib/domain/site.ts'
import { homeContent, homeText } from '#lib/features/landing/landing.ts'
import { serverVersions } from '#lib/server/content.ts'
import { DocsPath } from '#lib/server/docs-path.ts'
import { langEntries } from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'

export const entries = langEntries

export function pageData(lang: Lang) {
  const text = homeText(lang)

  return {
    url: resolve('/[lang=lang]', { lang }),
    text,
    serverPath: Result.unwrap(DocsPath.selectedServer(serverVersions, lang)),
  }
}

type HomePage = Val<'HomePage', Record<never, never>, DocsPage>
const HomePage = Val.companion<HomePage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const server = DocsPath.selectedServer(serverVersions, page.lang)
      if (Result.isFailure(server)) return server

      return Result.succeed(
        homeContent(page.lang, page.url, {
          gettingStarted: resolve('/[lang=lang]/getting-started', { lang: page.lang }),
          library: resolve('/[lang=lang]/library', { lang: page.lang }),
          cli: resolve('/[lang=lang]/cli', { lang: page.lang }),
          server: server.value,
          overview: resolve('/[lang=lang]/[...document=html]', {
            lang: page.lang,
            document: 'overview',
          }),
        }),
      )
    },
  }))
  .build()

export function homePages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return Result.sequence(Lang.all(), (lang) =>
    pipe(
      DocsPage.fields({
        lang,
        path: resolve('/[lang=lang]', { lang }),
        title: SITE_NAME,
        heading: homeText(lang).title,
        llmsScope: LlmsScope.Overview.create({}),
      }),
      Result.map((fields) => HomePage.dyn<DocsPage>(HomePage.seal(fields))),
    ),
  )
}
