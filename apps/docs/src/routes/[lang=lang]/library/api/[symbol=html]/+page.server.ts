import { error } from '@sveltejs/kit'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, findRedirectEntry, routeEntries } from '#lib/server/pages.js'
import { movedPage } from '#lib/server/redirect.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () => routeEntries('/[lang=lang]/library/api/[symbol=html]')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage('/[lang=lang]/library/api/[symbol=html]', params)
  if (!page) {
    const retired = await findRedirectEntry('/[lang=lang]/library/api/[symbol=html]', params)
    if (!retired) error(404)
    return { retired: movedPage(retired.destination, retired.label) }
  }
  return {
    retired: undefined,
    layout: await layoutContext({
      lang: page.lang,
      title: page.title,
      description: page.description,
      pathname: page.url,
      sourceUrl: page.sourceUrl,
    }),
    symbol: page.source.symbol,
    packageName: page.source.core.package.name,
    packageVersion: page.source.core.package.version,
  }
}
