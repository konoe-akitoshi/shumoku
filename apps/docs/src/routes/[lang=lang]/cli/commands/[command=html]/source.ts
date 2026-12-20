import { resolve } from '$app/paths'
import { Val } from 'valof'
import { cliCommandContent } from '#lib/reference/cli.js'
import { langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  LlmsScope,
  PageSource,
  PageTitle,
  SearchIndexing,
} from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'

export const entries = async () =>
  (await docsRuntime.models.loadCliReference()).commands.flatMap(({ name }) =>
    langs.map((lang) => ({ lang, command: name })),
  )

export async function findCommand(name: string) {
  const cli = await docsRuntime.models.loadCliReference()
  const command = cli.commands.find((candidate) => candidate.name === name)
  return command ? { cli, command } : undefined
}

type CliCommandName = Val<'CliCommandName', string>
const CliCommandName = Val.companion<CliCommandName>().build()

type CliCommandPage = Val<'CliCommandPage', { commandName: CliCommandName }, DocsPage>
const CliCommandPage = Val.companion<CliCommandPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const cli = await docsRuntime.models.loadCliReference()
      const command = cli.commands.find(({ name }) => name === page.commandName)
      if (!command) throw new Error(`CLI command not found: ${page.commandName}`)
      return cliCommandContent(page.lang, page.url, cli, command)
    },
  }))
  .build()

type CliCommandsPageSource = Val<'CliCommandsPageSource', Record<never, never>, PageSource>
export const CliCommandsPageSource = Val.companion<CliCommandsPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const cli = await docsRuntime.models.loadCliReference()
      return cli.commands.flatMap((command) =>
        langs.map((lang) => {
          const title = PageTitle.seal(command.usage)
          return CliCommandPage.dyn<DocsPage>(
            CliCommandPage.seal({
              url: DocsPath.seal(
                resolve('/[lang=lang]/cli/commands/[command=html]', {
                  lang,
                  command: command.name,
                }),
              ),
              lang,
              title,
              llmsScope: LlmsScope.Cli.create({}),
              search: SearchIndexing.defaultIndexed(title),
              server: undefined,
              commandName: CliCommandName.seal(command.name),
            }),
          )
        }),
      )
    },
  }))
  .build()
