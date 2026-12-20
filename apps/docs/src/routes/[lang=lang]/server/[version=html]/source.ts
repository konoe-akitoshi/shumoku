import { resolve } from '$app/paths'
import { absolutizeMarkdownLinks, markdownSearchSections } from '#lib/markdown.js'
import { joinBlocks, joinText, versionNoticeText } from '#lib/reference/format.js'
import { serverEyebrow, serverOverviewText } from '#lib/reference/site.js'
import { guideRouteSlug, localizedGuides, versionedGuideBody } from '#lib/server-version.js'
import { langs } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import {
  absoluteSiteUrl,
  type DocsPage,
  serverMeta,
  serverSearchScope,
} from '#lib/server/page-source.js'
import { versionEntries } from '#lib/server/server-docs.js'
import { siteUrl } from '#lib/site.js'

export const entries = versionEntries

export async function pages(): Promise<DocsPage[]> {
  const versions = await loadServerVersions()
  return versions.versions.flatMap((artifact) => {
    const version = artifact.release.version
    const searchScope = serverSearchScope(artifact, versions)
    const server = serverMeta(artifact)
    const llmsScope = `server/${version}`
    return langs.map((lang) => {
      const url = resolve('/[lang=lang]/server/[version=html]', { lang, version })
      const guides = localizedGuides(artifact, lang)
      const overview = guides.find(({ id }) => id === 'server.overview')
      if (!overview) throw new Error(`Server ${version} has no localized overview guide`)
      const otherGuides = guides.filter(({ id }) => id !== 'server.overview')
      const text = serverOverviewText(lang, artifact.release.productVersion)
      return {
        url,
        lang,
        title: text.title,
        llmsScope,
        searchable: true,
        searchScope,
        server,
        content: async () => {
          const prepared = versionedGuideBody(overview.body, lang, version)
          const eyebrow = serverEyebrow(artifact)
          const notice = versionNoticeText(lang, artifact.release.channel)
          const apiHref = resolve('/[lang=lang]/server/[version=html]/api', { lang, version })
          const pluginsHref = resolve('/[lang=lang]/server/[version=html]/plugins', {
            lang,
            version,
          })
          const apiCount = artifact.references.api.operations.length
          const pluginCount = artifact.references.plugins.plugins.length
          const docList = [
            `- [**Server API**](${absoluteSiteUrl(apiHref)}) — OpenAPI · ${apiCount}`,
            `- [**Plugins**](${absoluteSiteUrl(pluginsHref)}) — Descriptors · ${pluginCount}`,
          ].join('\n')
          const guideList = otherGuides
            .map((guide) => {
              const href = resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', {
                lang,
                version,
                slug: guideRouteSlug(guide),
              })
              return `- [**${guide.title}**](${absoluteSiteUrl(href)}) — ${guide.description}`
            })
            .join('\n')
          return {
            markdown: joinBlocks([
              notice,
              eyebrow,
              text.description,
              absolutizeMarkdownLinks(prepared, siteUrl),
              `## ${text.documentation}`,
              docList,
              `## ${text.guides}`,
              guideList,
            ]),
            sections: await markdownSearchSections(prepared, url, text.title, {
              intro: joinText([notice, eyebrow, text.description]),
              outro: joinText([
                text.documentation,
                `Server API OpenAPI · ${apiCount}`,
                `Plugins Descriptors · ${pluginCount}`,
                text.guides,
                ...otherGuides.flatMap((guide) => [guide.title, guide.description]),
              ]),
            }),
          }
        },
      }
    })
  })
}
