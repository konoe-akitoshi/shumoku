import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { Lang } from '#lib/domain/site.js'
import { gettingStartedContent, gettingStartedText } from '#lib/features/reference/site.js'
import { serverVersions } from '#lib/server/content.js'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { langEntries } from '#lib/server/docs.js'
import { LlmsScope } from '#lib/server/llms.js'
import { DocsPage, PageSource } from '#lib/server/page-source.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'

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

type GettingStartedPageSource = Val<'GettingStartedPageSource', Record<never, never>, PageSource>
export const GettingStartedPageSource = Val.companion<GettingStartedPageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(Lang.all(), (lang) => {
        const labels = gettingStartedText(lang)
        return pipe(
          Result.sequence({
            title: PageTitle.seal(labels.title),
            url: DocsPath.seal(resolve('/[lang=lang]/getting-started', { lang })),
          }),
          Result.map(({ title, url }) =>
            GettingStartedPage.dyn<DocsPage>(
              GettingStartedPage.seal({
                url,
                lang,
                title,
                llmsScope: LlmsScope.Overview.create({}),
                search: SearchIndexing.defaultIndexed(title),
                server: undefined,
              }),
            ),
          ),
        )
      }),
  }))
  .build()
