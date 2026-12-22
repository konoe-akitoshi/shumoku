import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { RepositoryPage } from '#lib/domain/repository.ts'
import { siteUrl, SiteUrl } from '#lib/domain/site.ts'
import { prepareRepositoryMarkdown } from '#lib/features/article/article.ts'
import {
  fallbackNoteText,
  joinBlocks,
  joinText,
  PageContent,
} from '#lib/features/reference/format.ts'
import { libraryOverviewText } from '#lib/features/reference/site.ts'
import { coreReference, repositoryDocs, yamlReference } from '#lib/server/content.ts'
import { DocsPath, PageTitle } from '#lib/server/docs-path.ts'
import { langEntries, langs } from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { markdownRenderer } from '#lib/server/markdown-renderer.ts'
import { DocsPage, DocsResourceNotFoundError, PageSource } from '#lib/server/page-source.ts'
import { SearchIndexing } from '#lib/server/search-indexing.ts'
import { absolutizeMarkdownLinks } from '#lib/shared/markdown/markdown.ts'

export const entries = langEntries

export function libraryOverviewPage() {
  const page = repositoryDocs.pages.find(({ id }) => id === 'library-overview')
  if (!page) {
    return Result.fail(
      new DocsResourceNotFoundError({ kind: 'Repository document', id: 'library-overview' }),
    )
  }

  return Result.succeed(page)
}

type LibraryOverviewPage = Val<'LibraryOverviewPage', { overview: RepositoryPage }, DocsPage>
const LibraryOverviewPage = Val.companion<LibraryOverviewPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const { overview } = page
      const labels = libraryOverviewText(
        page.lang,
        yamlReference.sections.length,
        coreReference.symbols.length,
      )
      const localizedResult = RepositoryPage.localized(overview, page.lang)
      if (Result.isFailure(localizedResult)) return localizedResult
      const localized = localizedResult.value

      const preparedResult = prepareRepositoryMarkdown(
        overview,
        repositoryDocs.pages,
        page.lang,
        repositoryDocs.sourceCommit,
        { stripTitle: true },
      )
      if (Result.isFailure(preparedResult)) return preparedResult
      const prepared = preparedResult.value

      const fallback = localized.fallback ? fallbackNoteText(page.lang, 'english') : undefined
      const hrefs = Result.sequence({
        yaml: DocsPath.seal(resolve('/[lang=lang]/library/yaml', { lang: page.lang })),
        api: DocsPath.seal(resolve('/[lang=lang]/library/api', { lang: page.lang })),
      })
      if (Result.isFailure(hrefs)) return hrefs

      const referenceList = [
        `- [**${labels.yaml}**](${SiteUrl.resolve(siteUrl, hrefs.value.yaml)}) — ${labels.yamlDescription}`,
        `- [**${labels.api}**](${SiteUrl.resolve(siteUrl, hrefs.value.api)}) — ${labels.apiDescription}`,
      ].join('\n')

      return Result.succeed(
        PageContent.create(
          joinBlocks([
            '@shumoku packages',
            labels.description,
            fallback,
            absolutizeMarkdownLinks(prepared, siteUrl),
            `## ${labels.reference}`,
            referenceList,
          ]),
          await markdownRenderer.searchSections(prepared, page.url, labels.title, {
            intro: joinText(['@shumoku packages', labels.description, fallback]),
            outro: joinText([
              labels.reference,
              labels.yaml,
              labels.yamlDescription,
              labels.api,
              labels.apiDescription,
            ]),
          }),
        ),
      )
    },
  }))
  .build()

type LibraryOverviewPageSource = Val<'LibraryOverviewPageSource', Record<never, never>, PageSource>
export const LibraryOverviewPageSource = Val.companion<LibraryOverviewPageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) => {
      const overview = libraryOverviewPage()
      if (Result.isFailure(overview)) return overview

      return Result.sequence(langs, (lang) => {
        const labels = libraryOverviewText(
          lang,
          yamlReference.sections.length,
          coreReference.symbols.length,
        )
        return pipe(
          Result.sequence({
            title: PageTitle.seal(labels.title),
            url: DocsPath.seal(resolve('/[lang=lang]/library', { lang })),
          }),
          Result.map(({ title, url }) =>
            LibraryOverviewPage.dyn<DocsPage>(
              LibraryOverviewPage.seal({
                url,
                lang,
                title,
                llmsScope: LlmsScope.Library.create({}),
                search: SearchIndexing.defaultIndexed(title),
                server: undefined,
                overview: overview.value,
              }),
            ),
          ),
        )
      })
    },
  }))
  .build()
