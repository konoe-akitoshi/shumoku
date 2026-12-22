import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { cliReference } from '#lib/server/content.ts'
import { DocsLayoutData } from '#lib/server/layout.ts'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, findCommand } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = ({ params: { lang, command: name } }) => {
  const command = findCommand(name)
  if (!command) error(404)
  return {
    layout: DocsLayoutData.forPage({
      lang,
      title: command.usage,
      description: command.summary,
      pathname: resolve('/[lang=lang]/cli/commands/[command=html]', { lang, command: name }),
      sourceUrl: cliReference.source.url,
    }),
    command,
    packageName: cliReference.package.name,
    packageVersion: cliReference.package.version,
    source: cliReference.source,
  }
}
