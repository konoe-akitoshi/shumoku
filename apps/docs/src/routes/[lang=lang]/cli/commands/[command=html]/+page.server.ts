import { error } from '@sveltejs/kit'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, routeEntries } from '#lib/server/pages.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () =>
  routeEntries('/[lang=lang]/cli/commands/[command=html]')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage('/[lang=lang]/cli/commands/[command=html]', params)
  if (!page) error(404)
  return {
    layout: await layoutContext({
      lang: page.lang,
      title: page.title,
      description: page.description,
      pathname: page.url,
      sourceUrl: page.sourceUrl,
    }),
    command: page.source.command,
    packageName: page.source.cli.package.name,
    packageVersion: page.source.cli.package.version,
    source: page.source.cli.source,
  }
}
