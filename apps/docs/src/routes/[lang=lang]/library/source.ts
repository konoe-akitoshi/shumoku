import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { siteUrl } from '#lib/domain/site.js'
import { localizedPage, prepareRepositoryMarkdown } from '#lib/features/article/article.js'
import {
  fallbackNoteText,
  joinBlocks,
  joinText,
  PageContent,
} from '#lib/features/reference/format.js'
import { libraryOverviewText } from '#lib/features/reference/site.js'
import { langEntries, langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  DocsResourceNotFoundError,
  LlmsScope,
  PageSource,
  PageTitle,
  SearchIndexing,
} from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'
import { absolutizeMarkdownLinks } from '#lib/shared/markdown/markdown.js'

export const entries = langEntries

export async function libraryOverviewModel() {
  const [core, yaml, repositoryDocs] = await Promise.all([
    docsRuntime.models.loadCoreReference(),
    docsRuntime.models.loadYamlReference(),
    docsRuntime.models.loadRepositoryDocs(),
  ])
  if (Result.isFailure(core)) return core
  if (Result.isFailure(yaml)) return yaml
  if (Result.isFailure(repositoryDocs)) return repositoryDocs

  const overview = repositoryDocs.value.pages.find(({ id }) => id === 'library-overview')
  if (!overview) {
    return Result.fail(
      new DocsResourceNotFoundError({ kind: 'Repository document', id: 'library-overview' }),
    )
  }

  return Result.succeed({
    core: core.value,
    yaml: yaml.value,
    repositoryDocs: repositoryDocs.value,
    overview,
  })
}

type LibraryOverviewPage = Val<'LibraryOverviewPage', Record<never, never>, DocsPage>
const LibraryOverviewPage = Val.companion<LibraryOverviewPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const modelResult = await libraryOverviewModel()
      if (Result.isFailure(modelResult)) return modelResult
      const { core, yaml, repositoryDocs, overview } = modelResult.value

      const labels = libraryOverviewText(page.lang, yaml.sections.length, core.symbols.length)
      const localizedResult = localizedPage(overview, page.lang)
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
      const yamlHref = DocsPath.seal(resolve('/[lang=lang]/library/yaml', { lang: page.lang }))
      if (Result.isFailure(yamlHref)) return yamlHref

      const apiHref = DocsPath.seal(resolve('/[lang=lang]/library/api', { lang: page.lang }))
      if (Result.isFailure(apiHref)) return apiHref

      const referenceList = [
        `- [**${labels.yaml}**](${DocsPath.absoluteUrl(yamlHref.value)}) — ${labels.yamlDescription}`,
        `- [**${labels.api}**](${DocsPath.absoluteUrl(apiHref.value)}) — ${labels.apiDescription}`,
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
        ),
      )
    },
  }))
  .build()

type LibraryOverviewPageSource = Val<'LibraryOverviewPageSource', Record<never, never>, PageSource>
export const LibraryOverviewPageSource = Val.companion<LibraryOverviewPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const modelResult = await libraryOverviewModel()
      if (Result.isFailure(modelResult)) return modelResult
      const { core, yaml } = modelResult.value

      return Result.sequence(
        langs.map((lang) => {
          const labels = libraryOverviewText(lang, yaml.sections.length, core.symbols.length)
          const title = PageTitle.seal(labels.title)
          if (Result.isFailure(title)) return title

          const url = DocsPath.seal(resolve('/[lang=lang]/library', { lang }))
          if (Result.isFailure(url)) return url

          return Result.succeed(
            LibraryOverviewPage.dyn<DocsPage>(
              LibraryOverviewPage.seal({
                url: url.value,
                lang,
                title: title.value,
                llmsScope: LlmsScope.Library.create({}),
                search: SearchIndexing.defaultIndexed(title.value),
                server: undefined,
              }),
            ),
          )
        }),
      )
    },
  }))
  .build()
