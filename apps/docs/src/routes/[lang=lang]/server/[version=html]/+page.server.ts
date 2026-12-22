import { resolve } from '$app/paths'
import { ServerDocsArtifact, ServerGuideArtifact } from '#lib/domain/server-docs.js'
import { serverEyebrow, serverOverviewText } from '#lib/features/reference/site.js'
import { DocsLayoutData } from '#lib/server/layout.js'
import { markdownRenderer } from '#lib/server/markdown-renderer.js'
import { DocsResourceNotFoundError } from '#lib/server/page-source.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, version } }) => {
  const { artifact, server } = serverArtifact(version)
  const guides = ServerDocsArtifact.localizedGuides(artifact, lang)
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
    layout: DocsLayoutData.forPage({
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
    html: await markdownRenderer.render(
      ServerGuideArtifact.versionedBody(overview, server.routeVersion),
    ),
    apiCount: artifact.references.api.operations.length,
    pluginCount: artifact.references.plugins.plugins.length,
    guides: guides
      .filter(({ id }) => id !== 'server.overview')
      .map((guide) => ({
        slug: ServerGuideArtifact.routeSlug(guide),
        title: guide.title,
        description: guide.description,
      })),
  }
}
