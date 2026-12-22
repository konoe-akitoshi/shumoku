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
import { cliOverviewText } from '#lib/features/reference/site.ts'
import { cliReference, repositoryDocs } from '#lib/server/content.ts'
import { DocsPath, PageTitle } from '#lib/server/docs-path.ts'
import { langEntries, langs } from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { markdownRenderer } from '#lib/server/markdown-renderer.ts'
import { DocsPage, DocsResourceNotFoundError, PageSource } from '#lib/server/page-source.ts'
import { SearchIndexing } from '#lib/server/search-indexing.ts'
import { absolutizeMarkdownLinks } from '#lib/shared/markdown/markdown.ts'

export const entries = langEntries

export function cliOverviewPage() {
  const page = repositoryDocs.pages.find(({ id }) => id === 'cli-overview')
  if (!page) {
    return Result.fail(
      new DocsResourceNotFoundError({ kind: 'Repository document', id: 'cli-overview' }),
    )
  }

  return Result.succeed(page)
}

type CliOverviewPage = Val<'CliOverviewPage', { overview: RepositoryPage }, DocsPage>
const CliOverviewPage = Val.companion<CliOverviewPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const { overview } = page
      const text = cliOverviewText(page.lang)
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

      const eyebrow = `${cliReference.package.name} · ${cliReference.package.version}`
      const fallback = localized.fallback ? fallbackNoteText(page.lang, 'english') : undefined
      const commandLinks = Result.sequence(cliReference.commands, (command) =>
        pipe(
          resolve('/[lang=lang]/cli/commands/[command=html]', {
            lang: page.lang,
            command: command.name,
          }),
          DocsPath.seal,
          Result.map(
            (href) =>
              `- [\`${command.usage}\`](${SiteUrl.resolve(siteUrl, href)}) — ${command.summary}`,
          ),
        ),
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
          await markdownRenderer.searchSections(prepared, page.url, text.title, {
            intro: joinText([eyebrow, text.description, fallback]),
            outro: joinText([
              text.commandReference,
              ...cliReference.commands.flatMap((command) => [command.usage, command.summary]),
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
    pages: (_self) => {
      const overview = cliOverviewPage()
      if (Result.isFailure(overview)) return overview

      return Result.sequence(langs, (lang) => {
        const text = cliOverviewText(lang)
        return pipe(
          Result.sequence({
            title: PageTitle.seal(text.title),
            url: DocsPath.seal(resolve('/[lang=lang]/cli', { lang })),
          }),
          Result.map(({ title, url }) =>
            CliOverviewPage.dyn<DocsPage>(
              CliOverviewPage.seal({
                url,
                lang,
                title,
                llmsScope: LlmsScope.Cli.create({}),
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
