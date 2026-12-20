import { error } from '@sveltejs/kit'
import { serverEyebrow } from '#lib/reference.js'
import { guideRouteSlug, renderVersionedGuide } from '#lib/server-version.js'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, routeEntries } from '#lib/server/pages.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () => routeEntries('/[lang=lang]/server/[version=html]')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage('/[lang=lang]/server/[version=html]', params)
  if (!page) error(404)
  const { artifact, overview, guides } = page.source
  const { server } = await serverArtifact(artifact.release.version)
  return {
    layout: await layoutContext({
      lang: page.lang,
      title: page.title,
      description: page.description,
      pathname: page.url,
      server,
    }),
    title: page.title,
    description: page.description,
    base: page.url,
    eyebrow: serverEyebrow(artifact),
    html: await renderVersionedGuide(overview.body, page.lang, artifact.release.version),
    apiCount: artifact.references.api.operations.length,
    pluginCount: artifact.references.plugins.plugins.length,
    guides: guides.map((guide) => ({
      slug: guideRouteSlug(guide),
      title: guide.title,
      description: guide.description,
    })),
  }
}
