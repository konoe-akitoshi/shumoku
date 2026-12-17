import { guideRouteSlug, localizedGuides, renderVersionedGuide } from '#lib/server-version.js'
import { layoutContext } from '#lib/server/layout.js'
import { serverArtifact, versionEntries } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = versionEntries

export const load: PageServerLoad = async ({ params: { lang, version }, url }) => {
  const { artifact, server } = await serverArtifact(version)
  const guides = localizedGuides(artifact, lang)
  const title = `Shumoku Server ${artifact.release.productVersion}`
  const description =
    lang === 'en'
      ? 'Version-matched guides and reference generated from the Server release.'
      : 'Serverリリースから生成した、バージョン一致のガイドとリファレンスです。'
  const overview = guides.find(({ id }) => id === 'server.overview')
  if (!overview) throw new Error(`Server ${version} has no localized overview guide`)
  return {
    layout: await layoutContext({ lang, title, description, pathname: url.pathname, server }),
    title,
    description,
    base: `/${lang}/server/${version}`,
    // A release built from a working tree names no commit.
    eyebrow: /^[0-9a-f]{40}$/.test(artifact.release.sourceCommit)
      ? `${artifact.release.channel} · ${artifact.release.sourceCommit.slice(0, 12)}`
      : artifact.release.channel,
    html: await renderVersionedGuide(overview.body, lang, version),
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
