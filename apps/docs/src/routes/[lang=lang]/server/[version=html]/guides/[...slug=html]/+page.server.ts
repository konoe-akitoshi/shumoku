import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { ServerGuideArtifact } from '#lib/domain/server-docs.js'
import { DocsLayoutData } from '#lib/server/layout.js'
import { markdownRenderer } from '#lib/server/markdown-renderer.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, version, slug } }) => {
  const { artifact, server } = serverArtifact(version)
  const guide = artifact.guides.find(
    (candidate) => candidate.locale === lang && ServerGuideArtifact.routeSlug(candidate) === slug,
  )
  if (!guide) error(404)
  return {
    layout: DocsLayoutData.forPage({
      lang,
      title: guide.title,
      description: guide.description,
      pathname: resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', {
        lang,
        version,
        slug,
      }),
      server,
    }),
    eyebrow: `${guide.owner} · ${guide.status}`,
    title: guide.title,
    description: guide.description,
    html: await markdownRenderer.render(
      ServerGuideArtifact.versionedBody(guide, server.routeVersion),
    ),
  }
}
