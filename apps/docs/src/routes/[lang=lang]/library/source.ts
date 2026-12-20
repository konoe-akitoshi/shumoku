import { resolve } from '$app/paths'
import { Val } from 'valof'
import { absolutizeMarkdownLinks } from '#lib/markdown.js'
import { fallbackNoteText, joinBlocks, joinText, PageContent } from '#lib/reference/format.js'
import { libraryOverviewText } from '#lib/reference/site.js'
import { localizedPage, prepareRepositoryMarkdown } from '#lib/repository-docs.js'
import { langEntries, langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  LlmsScope,
  PageSource,
  PageTitle,
  SearchIndexing,
} from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'
import { siteUrl } from '#lib/site.js'

export const entries = langEntries

export async function libraryOverviewModel() {
  const [core, yaml, repositoryDocs] = await Promise.all([
    docsRuntime.models.loadCoreReference(),
    docsRuntime.models.loadYamlReference(),
    docsRuntime.models.loadRepositoryDocs(),
  ])
  const overview = repositoryDocs.pages.find(({ id }) => id === 'library-overview')
  if (!overview) throw new Error('The Library overview is missing from repository documents')
  return { core, yaml, repositoryDocs, overview }
}

type LibraryOverviewPage = Val<'LibraryOverviewPage', Record<never, never>, DocsPage>
const LibraryOverviewPage = Val.companion<LibraryOverviewPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const { core, yaml, repositoryDocs, overview } = await libraryOverviewModel()
      const labels = libraryOverviewText(page.lang, yaml.sections.length, core.symbols.length)
      const localized = localizedPage(overview, page.lang)
      const prepared = prepareRepositoryMarkdown(
        overview,
        repositoryDocs.pages,
        page.lang,
        repositoryDocs.sourceCommit,
        { stripTitle: true },
      )
      const fallback = localized.fallback ? fallbackNoteText(page.lang, 'english') : undefined
      const yamlHref = DocsPath.seal(resolve('/[lang=lang]/library/yaml', { lang: page.lang }))
      const apiHref = DocsPath.seal(resolve('/[lang=lang]/library/api', { lang: page.lang }))
      const referenceList = [
        `- [**${labels.yaml}**](${DocsPath.absoluteUrl(yamlHref)}) — ${labels.yamlDescription}`,
        `- [**${labels.api}**](${DocsPath.absoluteUrl(apiHref)}) — ${labels.apiDescription}`,
      ].join('\n')
      return PageContent.create(
        joinBlocks([
          '@shumoku packages',
          labels.description,
          fallback,
          absolutizeMarkdownLinks(prepared, siteUrl),
          `## ${labels.reference}`,
          referenceList,
        ]),
        await docsRuntime.markdown.searchSections(prepared, page.url, labels.title, {
          intro: joinText(['@shumoku packages', labels.description, fallback]),
          outro: joinText([
            labels.reference,
            labels.yaml,
            labels.yamlDescription,
            labels.api,
            labels.apiDescription,
          ]),
        }),
      )
    },
  }))
  .build()

type LibraryOverviewPageSource = Val<'LibraryOverviewPageSource', Record<never, never>, PageSource>
export const LibraryOverviewPageSource = Val.companion<LibraryOverviewPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const { core, yaml } = await libraryOverviewModel()
      return langs.map((lang) => {
        const labels = libraryOverviewText(lang, yaml.sections.length, core.symbols.length)
        const title = PageTitle.seal(labels.title)
        return LibraryOverviewPage.dyn<DocsPage>(
          LibraryOverviewPage.seal({
            url: DocsPath.seal(resolve('/[lang=lang]/library', { lang })),
            lang,
            title,
            llmsScope: LlmsScope.Library.create({}),
            search: SearchIndexing.defaultIndexed(title),
            server: undefined,
          }),
        )
      })
    },
  }))
  .build()
