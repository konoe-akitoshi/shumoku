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
import { cliOverviewText } from '#lib/features/reference/site.js'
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

export async function cliOverviewModel() {
  const [cli, repositoryDocs] = await Promise.all([
    docsRuntime.models.loadCliReference(),
    docsRuntime.models.loadRepositoryDocs(),
  ])
  if (Result.isFailure(cli)) return cli
  if (Result.isFailure(repositoryDocs)) return repositoryDocs

  const overview = repositoryDocs.value.pages.find(({ id }) => id === 'cli-overview')
  if (!overview) {
    return Result.fail(
      new DocsResourceNotFoundError({ kind: 'Repository document', id: 'cli-overview' }),
    )
  }

  return Result.succeed({ cli: cli.value, repositoryDocs: repositoryDocs.value, overview })
}

type CliOverviewPage = Val<'CliOverviewPage', Record<never, never>, DocsPage>
const CliOverviewPage = Val.companion<CliOverviewPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const modelResult = await cliOverviewModel()
      if (Result.isFailure(modelResult)) return modelResult
      const { cli, repositoryDocs, overview } = modelResult.value

      const text = cliOverviewText(page.lang)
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

      const eyebrow = `${cli.package.name} · ${cli.package.version}`
      const fallback = localized.fallback ? fallbackNoteText(page.lang, 'english') : undefined
      const commandLinks = Result.sequence(
        cli.commands.map((command) => {
          const href = DocsPath.seal(
            resolve('/[lang=lang]/cli/commands/[command=html]', {
              lang: page.lang,
              command: command.name,
            }),
          )
          if (Result.isFailure(href)) return href

          return Result.succeed(
            `- [\`${command.usage}\`](${DocsPath.absoluteUrl(href.value)}) — ${command.summary}`,
          )
        }),
      )
      if (Result.isFailure(commandLinks)) return commandLinks

      const commandList = commandLinks.value.join('\n')

      return Result.succeed(
        PageContent.create(
          joinBlocks([
            eyebrow,
            text.description,
            fallback,
            absolutizeMarkdownLinks(prepared, siteUrl),
            `## ${text.commandReference}`,
            commandList,
          ]),
          await docsRuntime.markdown.searchSections(prepared, page.url, text.title, {
            intro: joinText([eyebrow, text.description, fallback]),
            outro: joinText([
              text.commandReference,
              ...cli.commands.flatMap((command) => [command.usage, command.summary]),
            ]),
          }),
        ),
      )
    },
  }))
  .build()

type CliOverviewPageSource = Val<'CliOverviewPageSource', Record<never, never>, PageSource>
export const CliOverviewPageSource = Val.companion<CliOverviewPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) =>
      Result.sequence(
        langs.map((lang) => {
          const text = cliOverviewText(lang)
          const title = PageTitle.seal(text.title)
          if (Result.isFailure(title)) return title

          const url = DocsPath.seal(resolve('/[lang=lang]/cli', { lang }))
          if (Result.isFailure(url)) return url

          return Result.succeed(
            CliOverviewPage.dyn<DocsPage>(
              CliOverviewPage.seal({
                url: url.value,
                lang,
                title: title.value,
                llmsScope: LlmsScope.Cli.create({}),
                search: SearchIndexing.defaultIndexed(title.value),
                server: undefined,
              }),
            ),
          )
        }),
      ),
  }))
  .build()
