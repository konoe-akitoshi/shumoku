import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { Lang, siteName } from '#lib/domain/site.ts'
import { homeContent, homeText } from '#lib/features/reference/site.ts'
import { serverVersions } from '#lib/server/content.ts'
import { DocsPath, PageTitle } from '#lib/server/docs-path.ts'
import { langEntries } from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { DocsPage, PageSource } from '#lib/server/page-source.ts'
import { SearchIndexing } from '#lib/server/search-indexing.ts'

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

type HomePageSource = Val<'HomePageSource', Record<never, never>, PageSource>
export const HomePageSource = Val.companion<HomePageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(Lang.all(), (lang) => {
        const text = homeText(lang)
        return pipe(
          Result.sequence({
            url: DocsPath.seal(resolve('/[lang=lang]', { lang })),
            title: PageTitle.seal(siteName),
            heading: PageTitle.seal(text.title),
          }),
          Result.map(({ url, title, heading }) =>
            HomePage.dyn<DocsPage>(
              HomePage.seal({
                url,
                lang,
                title,
                llmsScope: LlmsScope.Overview.create({}),
                search: SearchIndexing.defaultIndexed(heading),
                server: undefined,
              }),
            ),
          ),
        )
      }),
  }))
  .build()
