import { resolve } from '$app/paths'
import { type Dyn, Val } from 'valof'
import type { CliCommand } from '#lib/domain/reference.ts'
import { Lang } from '#lib/domain/site.ts'
import { cliCommandContent } from '#lib/features/reference/cli/cli.ts'
import { cliReference } from '#lib/server/content.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { DocsPage } from '#lib/server/page-source.ts'

export const entries = () =>
  cliReference.commands.flatMap(({ name }) => Lang.all().map((lang) => ({ lang, command: name })))

export function findCommand(name: string) {
  return cliReference.commands.find((candidate) => candidate.name === name)
}

type CliCommandPage = Val<'CliCommandPage', { command: CliCommand }, DocsPage>
const CliCommandPage = Val.companion<CliCommandPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => cliCommandContent(page.lang, page.url, cliReference, page.command),
  }))
  .build()

export function cliCommandPages(): Dyn<DocsPage>[] {
  return cliReference.commands.flatMap((command) =>
    Lang.all().map((lang) =>
      CliCommandPage.dyn<DocsPage>(
        CliCommandPage.seal({
          ...DocsPage.fields({
            lang,
            path: resolve('/[lang=lang]/cli/commands/[command=html]', {
              lang,
              command: command.name,
            }),
            title: command.usage,
            llmsScope: LlmsScope.Cli.create({}),
          }),
          command,
        }),
      ),
    ),
  )
}
