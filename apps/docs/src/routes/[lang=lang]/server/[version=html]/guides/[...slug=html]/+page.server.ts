import { error } from '@sveltejs/kit'
import { renderVersionedGuide } from '#lib/server-version.js'
import { layoutContext } from '#lib/server/layout.js'
import { findDocsPage, routeEntries } from '#lib/server/pages.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = () =>
  routeEntries('/[lang=lang]/server/[version=html]/guides/[...slug=html]')

export const load: PageServerLoad = async ({ params }) => {
  const page = await findDocsPage(
    '/[lang=lang]/server/[version=html]/guides/[...slug=html]',
    params,
  )
  if (!page) error(404)
  const { artifact, guide } = page.source
  const { server } = await serverArtifact(artifact.release.version)
  return {
    layout: await layoutContext({
      lang: page.lang,
      title: guide.title,
      description: guide.description,
      pathname: page.url,
      server,
    }),
    eyebrow: `${guide.owner} · ${guide.status}`,
    title: guide.title,
    description: guide.description,
    html: await renderVersionedGuide(guide.body, page.lang, artifact.release.version),
  }
}
