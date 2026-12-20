import { error } from '@sveltejs/kit'
import { gettingStartedText } from '#lib/reference.js'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, routeEntries } from '#lib/server/pages.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () => routeEntries('/[lang=lang]/getting-started')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage('/[lang=lang]/getting-started', params)
  if (!page) error(404)
  return {
    layout: await layoutContext({
      lang: page.lang,
      title: page.title,
      description: page.description,
      pathname: page.url,
    }),
    labels: gettingStartedText(page.lang),
    serverPath: page.source.serverPath,
  }
}
