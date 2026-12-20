import { resolve } from '$app/paths'
import { absolutizeMarkdownLinks, markdownSearchSections } from '#lib/markdown.js'
import { joinBlocks, joinText, versionNoticeText } from '#lib/reference/format.js'
import { guideRouteSlug, versionedGuideBody } from '#lib/server-version.js'
import { loadServerVersions } from '#lib/server/model.js'
import { type DocsPage, serverMeta, serverSearchScope } from '#lib/server/page-source.js'
import { siteUrl } from '#lib/site.js'

export const entries = async () =>
  (await loadServerVersions()).versions.flatMap((artifact) =>
    artifact.guides.map((guide) => ({
      lang: guide.locale,
      version: artifact.release.version,
      slug: guideRouteSlug(guide),
    })),
  )

export async function pages(): Promise<DocsPage[]> {
  const versions = await loadServerVersions()
  return versions.versions.flatMap((artifact) => {
    const version = artifact.release.version
    const searchScope = serverSearchScope(artifact, versions)
    const server = serverMeta(artifact)
    const llmsScope = `server/${version}`
    return artifact.guides.map((guide) => {
      const lang = guide.locale
      const url = resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', {
        lang,
        version,
        slug: guideRouteSlug(guide),
      })
      return {
        url,
        lang,
        title: guide.title,
        llmsScope,
        searchable: guide.id !== 'server.overview',
        searchScope,
        server,
        content: async () => {
          const prepared = versionedGuideBody(guide.body, lang, version)
          const eyebrow = `${guide.owner} · ${guide.status}`
          const notice = versionNoticeText(lang, artifact.release.channel)
          return {
            markdown: joinBlocks([
              notice,
              eyebrow,
              guide.description,
              absolutizeMarkdownLinks(prepared, siteUrl),
            ]),
            sections: await markdownSearchSections(prepared, url, guide.title, {
              intro: joinText([notice, eyebrow, guide.description]),
            }),
          }
        },
      }
    })
  })
}
