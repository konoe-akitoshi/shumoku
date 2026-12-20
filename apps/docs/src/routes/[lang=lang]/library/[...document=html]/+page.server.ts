import { error } from '@sveltejs/kit'
import { repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, routeEntries } from '#lib/server/pages.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () => routeEntries('/[lang=lang]/library/[...document=html]')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage('/[lang=lang]/library/[...document=html]', params)
  if (!page) error(404)
  const doc = await repositoryDocument(
    page.source.page,
    page.source.pages,
    page.lang,
    page.source.sourceRef,
  )
  return {
    layout: await layoutContext({
      lang: page.lang,
      title: doc.title,
      description: doc.description,
      pathname: page.url,
    }),
    document: doc,
  }
}
