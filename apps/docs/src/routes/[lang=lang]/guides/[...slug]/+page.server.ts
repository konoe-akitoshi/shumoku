import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { guideRouteSlug, localizedGuides, selectedServerArtifact } from '#lib/server-version.js'
import { langs } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import { movedPage } from '#lib/server/redirect.js'
import type { EntryGenerator, PageServerLoad } from './$types'

// A page from before the site's current URLs. It sends the reader to the page that replaced it.
export const csr = false

export const entries: EntryGenerator = async () => {
  const artifact = selectedServerArtifact(await loadServerVersions())
  if (!artifact) return []
  return langs.flatMap((lang) =>
    localizedGuides(artifact, lang).map(({ slug }) => ({ lang, slug })),
  )
}

export const load: PageServerLoad = async ({ params: { lang, slug } }) => {
  const artifact = selectedServerArtifact(await loadServerVersions())
  const guide = artifact && localizedGuides(artifact, lang).find((item) => item.slug === slug)
  if (!guide) error(404)
  return movedPage(
    resolve('/[lang=lang]/server/guides/[...slug]', { lang, slug: guideRouteSlug(guide) }),
    guide.title,
  )
}
