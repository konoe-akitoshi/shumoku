import { resolve } from '$app/paths'
import { Val } from 'valof'
import { absolutizeMarkdownLinks } from '#lib/markdown.js'
import { fallbackNoteText, joinBlocks, joinText, PageContent } from '#lib/reference/format.js'
import { cliOverviewText } from '#lib/reference/site.js'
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

export async function cliOverviewModel() {
  const [cli, repositoryDocs] = await Promise.all([
    docsRuntime.models.loadCliReference(),
    docsRuntime.models.loadRepositoryDocs(),
  ])
  const overview = repositoryDocs.pages.find(({ id }) => id === 'cli-overview')
  if (!overview) throw new Error('The CLI overview is missing from repository documents')
  return { cli, repositoryDocs, overview }
}

type CliOverviewPage = Val<'CliOverviewPage', Record<never, never>, DocsPage>
const CliOverviewPage = Val.companion<CliOverviewPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const { cli, repositoryDocs, overview } = await cliOverviewModel()
      const text = cliOverviewText(page.lang)
      const localized = localizedPage(overview, page.lang)
      const prepared = prepareRepositoryMarkdown(
        overview,
        repositoryDocs.pages,
        page.lang,
        repositoryDocs.sourceCommit,
        { stripTitle: true },
      )
      const eyebrow = `${cli.package.name} · ${cli.package.version}`
      const fallback = localized.fallback ? fallbackNoteText(page.lang, 'english') : undefined
      const commandList = cli.commands
        .map((command) => {
          const href = DocsPath.seal(
            resolve('/[lang=lang]/cli/commands/[command=html]', {
              lang: page.lang,
              command: command.name,
            }),
          )
          return `- [\`${command.usage}\`](${DocsPath.absoluteUrl(href)}) — ${command.summary}`
        })
        .join('\n')
      return PageContent.create(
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
      )
    },
  }))
  .build()

type CliOverviewPageSource = Val<'CliOverviewPageSource', Record<never, never>, PageSource>
export const CliOverviewPageSource = Val.companion<CliOverviewPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) =>
      langs.map((lang) => {
        const text = cliOverviewText(lang)
        const title = PageTitle.seal(text.title)
        return CliOverviewPage.dyn<DocsPage>(
          CliOverviewPage.seal({
            url: DocsPath.seal(resolve('/[lang=lang]/cli', { lang })),
            lang,
            title,
            llmsScope: LlmsScope.Cli.create({}),
            search: SearchIndexing.defaultIndexed(title),
            server: undefined,
          }),
        )
      }),
  }))
  .build()
