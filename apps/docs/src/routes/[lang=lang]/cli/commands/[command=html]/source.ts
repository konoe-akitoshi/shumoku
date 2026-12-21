import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { Val } from 'valof'
import { cliCommandContent } from '#lib/features/reference/cli/cli.js'
import { cliReference } from '#lib/server/content.js'
import { langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  DocsResourceNotFoundError,
  LlmsScope,
  PageSource,
  PageTitle,
  SearchIndexing,
} from '#lib/server/page-source.js'

export const entries = () =>
  cliReference.commands.flatMap(({ name }) => langs.map((lang) => ({ lang, command: name })))

export function findCommand(name: string) {
  return cliReference.commands.find((candidate) => candidate.name === name)
}

type CliCommandName = Val<'CliCommandName', string>
const CliCommandName = Val.companion<CliCommandName>().build()

type CliCommandPage = Val<'CliCommandPage', { commandName: CliCommandName }, DocsPage>
const CliCommandPage = Val.companion<CliCommandPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const command = cliReference.commands.find(({ name }) => name === page.commandName)
      if (!command) {
        return Result.fail(
          new DocsResourceNotFoundError({ kind: 'CLI command', id: page.commandName }),
        )
      }

      return Result.succeed(cliCommandContent(page.lang, page.url, cliReference, command))
    },
  }))
  .build()

type CliCommandsPageSource = Val<'CliCommandsPageSource', Record<never, never>, PageSource>
export const CliCommandsPageSource = Val.companion<CliCommandsPageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(
        cliReference.commands.flatMap((command) =>
          langs.map((lang) => {
            const title = PageTitle.seal(command.usage)
            if (Result.isFailure(title)) return title

            const url = DocsPath.seal(
              resolve('/[lang=lang]/cli/commands/[command=html]', {
                lang,
                command: command.name,
              }),
            )
            if (Result.isFailure(url)) return url

            return Result.succeed(
              CliCommandPage.dyn<DocsPage>(
                CliCommandPage.seal({
                  url: url.value,
                  lang,
                  title: title.value,
                  llmsScope: LlmsScope.Cli.create({}),
                  search: SearchIndexing.defaultIndexed(title.value),
                  server: undefined,
                  commandName: CliCommandName.seal(command.name),
                }),
              ),
            )
          }),
        ),
      ),
  }))
  .build()
