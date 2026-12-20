import { resolve } from '$app/paths'
import { cliCommandContent } from '#lib/reference/cli.js'
import { langs } from '#lib/server/docs.js'
import { loadCliReference } from '#lib/server/model.js'
import type { DocsPage } from '#lib/server/page-source.js'

export const entries = async () =>
  (await loadCliReference()).commands.flatMap(({ name }) =>
    langs.map((lang) => ({ lang, command: name })),
  )

export async function findCommand(name: string) {
  const cli = await loadCliReference()
  const command = cli.commands.find((candidate) => candidate.name === name)
  return command ? { cli, command } : undefined
}

export async function pages(): Promise<DocsPage[]> {
  const cli = await loadCliReference()
  return cli.commands.flatMap((command) =>
    langs.map((lang) => {
      const url = resolve('/[lang=lang]/cli/commands/[command=html]', {
        lang,
        command: command.name,
      })
      return {
        url,
        lang,
        title: command.usage,
        llmsScope: 'cli',
        searchable: true,
        searchScope: 'default',
        content: () => cliCommandContent(lang, url, cli, command),
      }
    }),
  )
}
