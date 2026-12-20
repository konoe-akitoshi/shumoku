import { error } from '@sveltejs/kit'
import { repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, routeEntries } from '#lib/server/pages.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () =>
  routeEntries('/[lang=lang]/server/[version=html]/[...document=html]')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage('/[lang=lang]/server/[version=html]/[...document=html]', params)
  if (!page) error(404)
  const { server } = await serverArtifact(page.source.serverVersion)
  const doc = await repositoryDocument(
    page.source.page,
    page.source.pages,
    page.lang,
    page.source.sourceRef,
    page.source.serverVersion,
  )
  return {
    layout: await layoutContext({
      lang: page.lang,
      title: doc.title,
      description: doc.description,
      pathname: page.url,
      server,
    }),
    document: doc,
  }
}
