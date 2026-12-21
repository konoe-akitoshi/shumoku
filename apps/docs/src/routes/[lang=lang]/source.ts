import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { Lang, siteName } from '#lib/domain/site.js'
import { homeContent, homeText } from '#lib/features/reference/site.js'
import { langEntries } from '#lib/server/docs.js'
import { docsModels } from '#lib/server/instances.js'
import {
  DocsPage,
  DocsPath,
  LlmsScope,
  PageSource,
  PageTitle,
  SearchIndexing,
  selectedServerUrl,
} from '#lib/server/page-source.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'

export const entries = langEntries

export async function pageData(lang: Lang) {
  const versions = unwrapResult(await docsModels.loadServerVersions())
  const text = homeText(lang)

  return {
    url: resolve('/[lang=lang]', { lang }),
    text,
    serverPath: unwrapResult(selectedServerUrl(versions, lang)),
  }
}

type HomePage = Val<'HomePage', Record<never, never>, DocsPage>
const HomePage = Val.companion<HomePage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const versions = await docsModels.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      const server = selectedServerUrl(versions.value, page.lang)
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
    pages: async (_self) =>
      Result.sequence(
        Lang.all().map((lang) => {
          const text = homeText(lang)
          const url = DocsPath.seal(resolve('/[lang=lang]', { lang }))
          if (Result.isFailure(url)) return url

          const title = PageTitle.seal(siteName)
          if (Result.isFailure(title)) return title

          const heading = PageTitle.seal(text.title)
          if (Result.isFailure(heading)) return heading

          return Result.succeed(
            HomePage.dyn<DocsPage>(
              HomePage.seal({
                url: url.value,
                lang,
                title: title.value,
                llmsScope: LlmsScope.Overview.create({}),
                search: SearchIndexing.defaultIndexed(heading.value),
                server: undefined,
              }),
            ),
          )
        }),
      ),
  }))
  .build()
