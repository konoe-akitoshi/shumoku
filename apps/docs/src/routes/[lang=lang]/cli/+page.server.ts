import { resolve } from '$app/paths'
import { cliOverviewText } from '#lib/features/reference/site.js'
import { repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { cliOverviewModel, entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const { cli, repositoryDocs, overview } = unwrapResult(await cliOverviewModel())
  const text = cliOverviewText(lang)
  const doc = unwrapResult(
    await repositoryDocument(overview, repositoryDocs.pages, lang, repositoryDocs.sourceCommit),
  )
  return {
    layout: await layoutContext({
      lang,
      title: text.title,
      description: text.description,
      pathname: resolve('/[lang=lang]/cli', { lang }),
    }),
    title: text.title,
    description: text.description,
    commandReference: text.commandReference,
    packageInfo: cli.package,
    fallback: doc.fallback,
    html: doc.html,
    commands: cli.commands.map(({ name, usage, summary }) => ({ name, usage, summary })),
  }
}
