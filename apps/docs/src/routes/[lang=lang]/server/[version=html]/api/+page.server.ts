import { error } from '@sveltejs/kit'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, routeEntries } from '#lib/server/pages.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () => routeEntries('/[lang=lang]/server/[version=html]/api')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage('/[lang=lang]/server/[version=html]/api', params)
  if (!page) error(404)
  const { artifact } = page.source
  const { server } = await serverArtifact(artifact.release.version)
  const { api, operations } = artifact.references.api
  return {
    layout: await layoutContext({
      lang: page.lang,
      title: page.title,
      description: page.description,
      pathname: page.url,
      server,
    }),
    api: { title: api.title, version: api.version },
    operations: operations.map(({ id, method, path, summary, tags }) => ({
      id,
      method,
      path,
      summary,
      tags,
    })),
    basePath: page.url,
  }
}
