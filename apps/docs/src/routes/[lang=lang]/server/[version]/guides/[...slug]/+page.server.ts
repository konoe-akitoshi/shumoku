import { error } from '@sveltejs/kit'
import { guideRouteSlug, renderVersionedGuide } from '#lib/server-version.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadServerVersions } from '#lib/server/model.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = async () =>
  (await loadServerVersions()).versions.flatMap((artifact) =>
    artifact.guides.map((guide) => ({
      lang: guide.locale,
      version: artifact.release.version,
      slug: guideRouteSlug(guide),
    })),
  )

export const load: PageServerLoad = async ({ params: { lang, version, slug }, url }) => {
  const { artifact, server } = await serverArtifact(version)
  const guide = artifact.guides.find(
    (candidate) => candidate.locale === lang && guideRouteSlug(candidate) === slug,
  )
  if (!guide) error(404)
  return {
    layout: await layoutContext({
      lang,
      title: guide.title,
      description: guide.description,
      pathname: url.pathname,
      server,
      searchable: guide.id !== 'server.overview',
    }),
    eyebrow: `${guide.owner} · ${guide.status}`,
    title: guide.title,
    description: guide.description,
    html: await renderVersionedGuide(guide.body, lang, version),
  }
}
