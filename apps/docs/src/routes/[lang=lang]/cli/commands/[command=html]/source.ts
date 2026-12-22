import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { cliCommandContent } from '#lib/features/reference/cli/cli.ts'
import { cliReference } from '#lib/server/content.ts'
import { DocsPath, PageTitle } from '#lib/server/docs-path.ts'
import { langs } from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { DocsPage, DocsResourceNotFoundError, PageSource } from '#lib/server/page-source.ts'
import { SearchIndexing } from '#lib/server/search-indexing.ts'

export const entries = () =>
  cliReference.commands.flatMap(({ name }) => langs.map((lang) => ({ lang, command: name })))

export function findCommand(name: string) {
  return cliReference.commands.find((candidate) => candidate.name === name)
}

type CliCommandPage = Val<'CliCommandPage', { commandName: string }, DocsPage>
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
            return pipe(
              Result.sequence({
                title: PageTitle.seal(command.usage),
                url: DocsPath.seal(
                  resolve('/[lang=lang]/cli/commands/[command=html]', {
                    lang,
                    command: command.name,
                  }),
                ),
              }),
              Result.map(({ title, url }) =>
                CliCommandPage.dyn<DocsPage>(
                  CliCommandPage.seal({
                    url,
                    lang,
                    title,
                    llmsScope: LlmsScope.Cli.create({}),
                    search: SearchIndexing.defaultIndexed(title),
                    server: undefined,
                    commandName: command.name,
                  }),
                ),
              ),
            )
          }),
        ),
      ),
  }))
  .build()
