import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import type { RepositoryPage } from '#lib/domain/repository.ts'
import { Lang, SiteUrl } from '#lib/domain/site.ts'
import { libraryOverviewText } from '#lib/features/landing/landing.ts'
import { coreReference, yamlReference } from '#lib/server/content.ts'
import {
  langEntries,
  PageOutro,
  repositoryPageContent,
  requireRepositoryPage,
} from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'

export const entries = langEntries

export function libraryOverviewPage() {
  return requireRepositoryPage('library-overview')
}

export function libraryOverviewLabels(lang: Lang) {
  return libraryOverviewText(lang, yamlReference.sections.length, coreReference.symbols.length)
}

type LibraryOverviewPage = Val<'LibraryOverviewPage', { overview: RepositoryPage }, DocsPage>
const LibraryOverviewPage = Val.companion<LibraryOverviewPage>()
  .implTrait(DocsPage, () => ({
    content: ({ overview, lang, url }) => {
      const labels = libraryOverviewLabels(lang)
      const yaml = SiteUrl.resolve(SiteUrl.docs(), resolve('/[lang=lang]/library/yaml', { lang }))
      const api = SiteUrl.resolve(SiteUrl.docs(), resolve('/[lang=lang]/library/api', { lang }))

      return repositoryPageContent({
        page: overview,
        lang,
        url,
        fallbackNote: 'english',
        title: labels.title,
        lead: ['@shumoku packages', labels.description],
        outro: PageOutro.seal({
          blocks: [
            `## ${labels.reference}`,
            [
              `- [**${labels.yaml}**](${yaml}) — ${labels.yamlDescription}`,
              `- [**${labels.api}**](${api}) — ${labels.apiDescription}`,
            ].join('\n'),
          ],
          text: [
            labels.reference,
            labels.yaml,
            labels.yamlDescription,
            labels.api,
            labels.apiDescription,
          ],
        }),
      })
    },
  }))
  .build()

export function libraryOverviewPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  const overview = libraryOverviewPage()
  if (Result.isFailure(overview)) return overview

  return Result.sequence(Lang.all(), (lang) =>
    pipe(
      DocsPage.fields({
        lang,
        path: resolve('/[lang=lang]/library', { lang }),
        title: libraryOverviewLabels(lang).title,
        llmsScope: LlmsScope.Library.create({}),
      }),
      Result.map((fields) =>
        LibraryOverviewPage.dyn<DocsPage>(
          LibraryOverviewPage.seal({ ...fields, overview: overview.value }),
        ),
      ),
    ),
  )
}
