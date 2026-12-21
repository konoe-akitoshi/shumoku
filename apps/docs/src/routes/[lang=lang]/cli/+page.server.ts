import { resolve } from '$app/paths'
import { cliOverviewText } from '#lib/features/reference/site.js'
import { cliReference, repositoryDocs } from '#lib/server/content.js'
import { repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { cliOverviewPage, entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const overview = unwrapResult(cliOverviewPage())
  const text = cliOverviewText(lang)
  const doc = unwrapResult(
    await repositoryDocument(overview, repositoryDocs.pages, lang, repositoryDocs.sourceCommit),
  )
  return {
    layout: layoutContext({
      lang,
      title: text.title,
      description: text.description,
      pathname: resolve('/[lang=lang]/cli', { lang }),
    }),
    title: text.title,
    description: text.description,
    commandReference: text.commandReference,
    packageInfo: cliReference.package,
    fallback: doc.fallback,
    html: doc.html,
    commands: cliReference.commands.map(({ name, usage, summary }) => ({ name, usage, summary })),
  }
}
