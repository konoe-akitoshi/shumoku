import { error } from '@sveltejs/kit'
import { langs } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadCliReference } from '#lib/server/model.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = async () =>
  (await loadCliReference()).commands.flatMap(({ name }) =>
    langs.map((lang) => ({ lang, command: name })),
  )

export const load: PageServerLoad = async ({ params: { lang, command: name }, url }) => {
  const model = await loadCliReference()
  const command = model.commands.find((candidate) => candidate.name === name)
  if (!command) error(404)
  return {
    layout: await layoutContext({
      lang,
      title: command.usage,
      description: command.summary,
      pathname: url.pathname,
      sourceUrl: model.source.url,
    }),
    command,
    packageName: model.package.name,
    packageVersion: model.package.version,
    source: model.source,
  }
}
