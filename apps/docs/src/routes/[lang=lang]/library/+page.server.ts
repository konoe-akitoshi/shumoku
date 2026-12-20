import { error } from '@sveltejs/kit'
import { libraryOverviewText } from '#lib/reference.js'
import { repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, routeEntries } from '#lib/server/pages.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () => routeEntries('/[lang=lang]/library')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage('/[lang=lang]/library', params)
  if (!page) error(404)
  const doc = await repositoryDocument(
    page.source.page,
    page.source.pages,
    page.lang,
    page.source.sourceRef,
  )
  const labels = libraryOverviewText(
    page.lang,
    page.source.yamlSectionCount,
    page.source.apiSymbolCount,
  )
  return {
    layout: await layoutContext({
      lang: page.lang,
      title: labels.title,
      description: labels.description,
      pathname: page.url,
    }),
    labels,
    fallback: doc.fallback,
    html: doc.html,
  }
}
