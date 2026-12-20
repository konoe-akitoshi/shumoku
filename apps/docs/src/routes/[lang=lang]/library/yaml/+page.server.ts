import { error } from '@sveltejs/kit'
import { yamlReferenceLabels } from '#lib/reference.js'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, routeEntries } from '#lib/server/pages.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () => routeEntries('/[lang=lang]/library/yaml')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage('/[lang=lang]/library/yaml', params)
  if (!page) error(404)
  return {
    layout: await layoutContext({
      lang: page.lang,
      title: page.title,
      description: page.description,
      pathname: page.url,
      sourceUrl: page.sourceUrl,
    }),
    labels: yamlReferenceLabels(page.lang),
    model: page.source.yaml,
  }
}
