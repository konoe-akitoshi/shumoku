import { error } from '@sveltejs/kit'
import { homeText } from '#lib/reference.js'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, routeEntries } from '#lib/server/pages.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () => routeEntries('/[lang=lang]')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage('/[lang=lang]', params)
  if (!page) error(404)
  return {
    layout: await layoutContext({
      lang: page.lang,
      title: 'Shumoku',
      description: page.description,
      pathname: page.url,
    }),
    text: homeText(page.lang),
    serverPath: page.source.serverPath,
  }
}
