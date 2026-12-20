import { error } from '@sveltejs/kit'
import { repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, routeEntries } from '#lib/server/pages.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () => routeEntries('/[lang=lang]/cli')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage('/[lang=lang]/cli', params)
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
      title: page.title,
      description: page.description,
      pathname: page.url,
    }),
    title: page.title,
    description: page.description,
    packageInfo: page.source.cli.package,
    fallback: doc.fallback,
    html: doc.html,
    commands: page.source.cli.commands.map(({ name, usage, summary }) => ({
      name,
      usage,
      summary,
    })),
  }
}
