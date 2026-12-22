import { resolve } from '$app/paths'
import { type Dyn, Val } from 'valof'
import { Lang } from '#lib/domain/site.ts'
import { gettingStartedContent, gettingStartedText } from '#lib/features/landing/landing.ts'
import { serverVersions } from '#lib/server/content.ts'
import { DocsPath } from '#lib/server/docs-path.ts'
import { langEntries } from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { DocsPage } from '#lib/server/page-source.ts'

export const entries = langEntries

export function pageData(lang: Lang) {
  const labels = gettingStartedText(lang)

  return {
    url: resolve('/[lang=lang]/getting-started', { lang }),
    labels,
    serverPath: DocsPath.selectedServer(serverVersions, lang),
  }
}

type GettingStartedPage = Val<'GettingStartedPage', Record<never, never>, DocsPage>
const GettingStartedPage = Val.companion<GettingStartedPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) =>
      gettingStartedContent(page.lang, page.url, {
        library: resolve('/[lang=lang]/library', { lang: page.lang }),
        cli: resolve('/[lang=lang]/cli', { lang: page.lang }),
        server: DocsPath.selectedServer(serverVersions, page.lang),
      }),
  }))
  .build()

export function gettingStartedPages(): Dyn<DocsPage>[] {
  return Lang.all().map((lang) =>
    GettingStartedPage.dyn<DocsPage>(
      GettingStartedPage.seal(
        DocsPage.fields({
          lang,
          path: resolve('/[lang=lang]/getting-started', { lang }),
          title: gettingStartedText(lang).title,
          llmsScope: LlmsScope.Overview.create({}),
        }),
      ),
    ),
  )
}
