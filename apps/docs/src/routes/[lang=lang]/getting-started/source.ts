import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { Lang } from '#lib/domain/site.js'
import { gettingStartedContent, gettingStartedText } from '#lib/features/reference/site.js'
import { langEntries } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  LlmsScope,
  PageSource,
  PageTitle,
  SearchIndexing,
  selectedServerUrl,
} from '#lib/server/page-source.js'
import { docsRuntime, unwrapResult } from '#lib/server/runtime.js'

export const entries = langEntries

export async function pageData(lang: Lang) {
  const versions = unwrapResult(await docsRuntime.models.loadServerVersions())
  const labels = gettingStartedText(lang)

  return {
    url: resolve('/[lang=lang]/getting-started', { lang }),
    labels,
    serverPath: selectedServerUrl(versions, lang),
  }
}

type GettingStartedPage = Val<'GettingStartedPage', Record<never, never>, DocsPage>
const GettingStartedPage = Val.companion<GettingStartedPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const versions = await docsRuntime.models.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      const server = selectedServerUrl(versions.value, page.lang)

      return Result.succeed(
        gettingStartedContent(page.lang, page.url, {
          library: resolve('/[lang=lang]/library', { lang: page.lang }),
          cli: resolve('/[lang=lang]/cli', { lang: page.lang }),
          server,
        }),
      )
    },
  }))
  .build()

type GettingStartedPageSource = Val<'GettingStartedPageSource', Record<never, never>, PageSource>
export const GettingStartedPageSource = Val.companion<GettingStartedPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) =>
      Result.succeed(
        Lang.all().map((lang) => {
          const labels = gettingStartedText(lang)
          const title = PageTitle.seal(labels.title)

          return GettingStartedPage.dyn<DocsPage>(
            GettingStartedPage.seal({
              url: DocsPath.seal(resolve('/[lang=lang]/getting-started', { lang })),
              lang,
              title,
              llmsScope: LlmsScope.Overview.create({}),
              search: SearchIndexing.defaultIndexed(title),
              server: undefined,
            }),
          )
        }),
      ),
  }))
  .build()
