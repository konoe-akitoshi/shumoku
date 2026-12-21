import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { Lang } from '#lib/domain/site.js'
import { gettingStartedContent, gettingStartedText } from '#lib/features/reference/site.js'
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
  const labels = gettingStartedText(lang)

  return {
    url: resolve('/[lang=lang]/getting-started', { lang }),
    labels,
    serverPath: unwrapResult(selectedServerUrl(versions, lang)),
  }
}

type GettingStartedPage = Val<'GettingStartedPage', Record<never, never>, DocsPage>
const GettingStartedPage = Val.companion<GettingStartedPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const versions = await docsModels.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      const server = selectedServerUrl(versions.value, page.lang)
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
    pages: async (_self) =>
      Result.sequence(
        Lang.all().map((lang) => {
          const labels = gettingStartedText(lang)
          const title = PageTitle.seal(labels.title)
          if (Result.isFailure(title)) return title

          const url = DocsPath.seal(resolve('/[lang=lang]/getting-started', { lang }))
          if (Result.isFailure(url)) return url

          return Result.succeed(
            GettingStartedPage.dyn<DocsPage>(
              GettingStartedPage.seal({
                url: url.value,
                lang,
                title: title.value,
                llmsScope: LlmsScope.Overview.create({}),
                search: SearchIndexing.defaultIndexed(title.value),
                server: undefined,
              }),
            ),
          )
        }),
      ),
  }))
  .build()
