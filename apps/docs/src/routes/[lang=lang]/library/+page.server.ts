import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { libraryOverviewText } from '#lib/features/reference/site.js'
import { coreReference, repositoryDocs, yamlReference } from '#lib/server/content.js'
import { RepositoryDocument } from '#lib/server/docs.js'
import { DocsLayoutData } from '#lib/server/layout.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, libraryOverviewPage } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const overview = Result.unwrap(libraryOverviewPage())
  const labels = libraryOverviewText(
    lang,
    yamlReference.sections.length,
    coreReference.symbols.length,
  )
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
      title: labels.title,
      description: labels.description,
      pathname: resolve('/[lang=lang]/library', { lang }),
    }),
    labels,
    fallback: doc.fallback,
    html: doc.html,
  }
}
