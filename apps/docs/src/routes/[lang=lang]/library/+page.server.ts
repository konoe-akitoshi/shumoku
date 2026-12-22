import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { RepositoryDocument } from '#lib/server/docs.ts'
import { DocsLayoutData } from '#lib/server/layout.ts'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, libraryOverviewLabels, libraryOverviewPage } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const overview = Result.unwrap(libraryOverviewPage())
  const labels = libraryOverviewLabels(lang)
  const doc = Result.unwrap(await RepositoryDocument.render(overview, lang, undefined))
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
