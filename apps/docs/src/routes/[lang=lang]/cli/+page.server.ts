import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { cliOverviewText } from '#lib/features/reference/site.js'
import { cliReference, repositoryDocs } from '#lib/server/content.js'
import { RepositoryDocument } from '#lib/server/docs.js'
import { DocsLayoutData } from '#lib/server/layout.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { cliOverviewPage, entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const overview = Result.unwrap(cliOverviewPage())
  const text = cliOverviewText(lang)
  const doc = Result.unwrap(
    await RepositoryDocument.render(overview, {
      pages: repositoryDocs.pages,
      lang,
      sourceRef: repositoryDocs.sourceCommit,
    }),
  )
  return {
    layout: DocsLayoutData.forPage({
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
