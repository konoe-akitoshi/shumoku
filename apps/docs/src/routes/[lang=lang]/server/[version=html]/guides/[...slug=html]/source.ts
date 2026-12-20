import { resolve } from '$app/paths'
import { Val } from 'valof'
import { absolutizeMarkdownLinks } from '#lib/markdown.js'
import { joinBlocks, joinText, PageContent, versionNoticeText } from '#lib/reference/format.js'
import { guideRouteSlug, versionedGuideBody } from '#lib/server-version.js'
import {
  DocsPage,
  DocsPath,
  DocsServerMeta,
  PageSource,
  PageTitle,
  SearchIndexing,
  ServerVersionScope,
} from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'
import { Lang, siteUrl } from '#lib/site.js'

export const entries = async () =>
  (await docsRuntime.models.loadServerVersions()).versions.flatMap((artifact) =>
    artifact.guides.map((guide) => ({
      lang: Lang.seal(guide.locale),
      version: artifact.release.version,
      slug: guideRouteSlug(guide),
    })),
  )

type ServerGuideId = Val<'ServerGuideId', string>
const ServerGuideId = Val.companion<ServerGuideId>().build()

type ServerGuidePage = Val<'ServerGuidePage', { guideId: ServerGuideId }, DocsPage>
const ServerGuidePage = Val.companion<ServerGuidePage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const versions = await docsRuntime.models.loadServerVersions()
      const artifact = DocsServerMeta.requireArtifact(page.server, versions)
      const guide = artifact.guides.find(
        (candidate) => candidate.id === page.guideId && candidate.locale === page.lang,
      )
      if (!guide) {
        throw new Error(
          `Server ${artifact.release.version} guide not found: ${page.guideId} (${page.lang})`,
        )
      }
      const prepared = versionedGuideBody(guide.body, page.lang, artifact.release.version)
      const eyebrow = `${guide.owner} · ${guide.status}`
      const notice = versionNoticeText(page.lang, artifact.release.channel)
      return PageContent.create(
        joinBlocks([
          notice,
          eyebrow,
          guide.description,
          absolutizeMarkdownLinks(prepared, siteUrl),
        ]),
        await docsRuntime.markdown.searchSections(prepared, page.url, guide.title, {
          intro: joinText([notice, eyebrow, guide.description]),
        }),
      )
    },
  }))
  .build()

type ServerGuidesPageSource = Val<'ServerGuidesPageSource', Record<never, never>, PageSource>
export const ServerGuidesPageSource = Val.companion<ServerGuidesPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const versions = await docsRuntime.models.loadServerVersions()
      return versions.versions.flatMap((artifact) => {
        const version = artifact.release.version
        const { server, searchScope, llmsScope } = ServerVersionScope.fromArtifact(
          artifact,
          versions,
        )
        return artifact.guides.map((guide) => {
          const lang = Lang.seal(guide.locale)
          const title = PageTitle.seal(guide.title)
          return ServerGuidePage.dyn<DocsPage>(
            ServerGuidePage.seal({
              url: DocsPath.seal(
                resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', {
                  lang,
                  version,
                  slug: guideRouteSlug(guide),
                }),
              ),
              lang,
              title,
              llmsScope,
              search: SearchIndexing.forPage(guide.id !== 'server.overview', searchScope, title),
              server,
              guideId: ServerGuideId.seal(guide.id),
            }),
          )
        })
      })
    },
  }))
  .build()
