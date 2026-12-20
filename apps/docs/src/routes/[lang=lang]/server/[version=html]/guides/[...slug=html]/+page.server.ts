import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import {
  guideRouteSlug,
  renderVersionedGuide,
} from '#lib/features/server-versions/server-version.js'
import { layoutContext } from '#lib/server/layout.js'
import { docsRuntime } from '#lib/server/runtime.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, version, slug } }) => {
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
    html: await renderVersionedGuide(guide.body, lang, version, docsRuntime.markdown),
  }
}
