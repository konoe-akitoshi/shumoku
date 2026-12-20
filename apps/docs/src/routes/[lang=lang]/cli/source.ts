import { resolve } from '$app/paths'
import { absolutizeMarkdownLinks, markdownSearchSections } from '#lib/markdown.js'
import { fallbackNoteText, joinBlocks, joinText } from '#lib/reference/format.js'
import { cliOverviewText } from '#lib/reference/site.js'
import { localizedPage, prepareRepositoryMarkdown } from '#lib/repository-docs.js'
import { langEntries, langs } from '#lib/server/docs.js'
import { loadCliReference, loadRepositoryDocs } from '#lib/server/model.js'
import { absoluteSiteUrl, type DocsPage } from '#lib/server/page-source.js'
import { siteUrl } from '#lib/site.js'

export const entries = langEntries

export async function cliOverviewModel() {
  const [cli, repositoryDocs] = await Promise.all([loadCliReference(), loadRepositoryDocs()])
  const overview = repositoryDocs.pages.find(({ id }) => id === 'cli-overview')
  if (!overview) throw new Error('The CLI overview is missing from repository documents')
  return { cli, repositoryDocs, overview }
}

export async function pages(): Promise<DocsPage[]> {
  const { cli, repositoryDocs, overview } = await cliOverviewModel()
  return langs.map((lang) => {
    const url = resolve('/[lang=lang]/cli', { lang })
    const text = cliOverviewText(lang)
    return {
      url,
      lang,
      title: text.title,
      llmsScope: 'cli',
      searchable: true,
      searchScope: 'default',
      content: async () => {
        const localized = localizedPage(overview, lang)
        const prepared = prepareRepositoryMarkdown(
          overview,
          repositoryDocs.pages,
          lang,
          repositoryDocs.sourceCommit,
          { stripTitle: true },
        )
        const eyebrow = `${cli.package.name} · ${cli.package.version}`
        const fallback = localized.fallback ? fallbackNoteText(lang, 'english') : undefined
        const commandList = cli.commands
          .map((command) => {
            const href = resolve('/[lang=lang]/cli/commands/[command=html]', {
              lang,
              command: command.name,
            })
            return `- [\`${command.usage}\`](${absoluteSiteUrl(href)}) — ${command.summary}`
          })
          .join('\n')
        return {
          markdown: joinBlocks([
            eyebrow,
            text.description,
            fallback,
            absolutizeMarkdownLinks(prepared, siteUrl),
            `## ${text.commandReference}`,
            commandList,
          ]),
          sections: await markdownSearchSections(prepared, url, text.title, {
            intro: joinText([eyebrow, text.description, fallback]),
            outro: joinText([
              text.commandReference,
              ...cli.commands.flatMap((command) => [command.usage, command.summary]),
            ]),
          }),
        }
      },
    }
  })
}
