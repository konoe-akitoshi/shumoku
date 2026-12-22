import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { ServerDocsArtifact, ServerGuideArtifact } from '#lib/domain/server-docs.ts'
import { serverEyebrow, serverOverviewText } from '#lib/features/reference/site.ts'
import { DocsLayoutData } from '#lib/server/layout.ts'
import { markdownRenderer } from '#lib/server/markdown-renderer.ts'
import { serverArtifact } from '#lib/server/server-docs.ts'
import type { EntryGenerator, PageServerLoad } from './$types'
import { serverOverviewGuide, entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, version } }) => {
  const { artifact, server } = serverArtifact(version)
  const guides = ServerDocsArtifact.localizedGuides(artifact, lang)
  const overview = Result.unwrap(serverOverviewGuide(artifact, lang))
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
