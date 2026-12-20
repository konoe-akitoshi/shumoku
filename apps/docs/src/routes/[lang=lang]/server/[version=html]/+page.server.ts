import { resolve } from '$app/paths'
import { serverEyebrow, serverOverviewText } from '#lib/features/reference/site.js'
import {
  guideRouteSlug,
  localizedGuides,
  renderVersionedGuide,
} from '#lib/features/server-versions/server-version.js'
import { layoutContext } from '#lib/server/layout.js'
import { DocsResourceNotFoundError } from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, version } }) => {
  const { artifact, server } = await serverArtifact(version)
  const guides = localizedGuides(artifact, lang)
  const overview = guides.find(({ id }) => id === 'server.overview')
  if (!overview) {
    throw new DocsResourceNotFoundError({
      kind: 'Server overview guide',
      id: `${version} (${lang})`,
    })
  }
  const text = serverOverviewText(lang, artifact.release.productVersion)
  const base = resolve('/[lang=lang]/server/[version=html]', { lang, version })
  return {
    layout: await layoutContext({
      lang,
      title: text.title,
      description: text.description,
      pathname: base,
      server,
    }),
    title: text.title,
    description: text.description,
    documentationLabel: text.documentation,
    guidesLabel: text.guides,
    base,
    eyebrow: serverEyebrow(artifact),
    html: await renderVersionedGuide(overview.body, lang, version, docsRuntime.markdown),
    apiCount: artifact.references.api.operations.length,
    pluginCount: artifact.references.plugins.plugins.length,
    guides: guides
      .filter(({ id }) => id !== 'server.overview')
      .map((guide) => ({
        slug: guideRouteSlug(guide),
        title: guide.title,
        description: guide.description,
      })),
  }
}
