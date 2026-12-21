import { resolve } from '$app/paths'
import { libraryOverviewText } from '#lib/features/reference/site.js'
import { coreReference, repositoryDocs, yamlReference } from '#lib/server/content.js'
import { repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, libraryOverviewPage } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const overview = unwrapResult(libraryOverviewPage())
  const labels = libraryOverviewText(
    lang,
    yamlReference.sections.length,
    coreReference.symbols.length,
  )
  const doc = unwrapResult(
    await repositoryDocument(overview, repositoryDocs.pages, lang, repositoryDocs.sourceCommit),
  )
  return {
    layout: layoutContext({
      lang,
      title: labels.title,
      description: labels.description,
      pathname: resolve('/[lang=lang]/library', { lang }),
    }),
    labels,
    fallback: doc.fallback,
    html: doc.html,
  }
}
