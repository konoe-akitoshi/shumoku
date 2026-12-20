import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { layoutContext } from '#lib/server/layout.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, findCommand } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, command: name } }) => {
  const found = await findCommand(name)
  if (!found) error(404)
  return {
    layout: await layoutContext({
      lang,
      title: found.command.usage,
      description: found.command.summary,
      pathname: resolve('/[lang=lang]/cli/commands/[command=html]', { lang, command: name }),
      sourceUrl: found.cli.source.url,
    }),
    command: found.command,
    packageName: found.cli.package.name,
    packageVersion: found.cli.package.version,
    source: found.cli.source,
  }
}
