import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { type Dyn, Val } from 'valof'
import { Lang, siteUrl } from '#lib/domain/site.js'
import {
  joinBlocks,
  joinText,
  PageContent,
  versionNoticeText,
} from '#lib/features/reference/format.js'
import { guideRouteSlug, versionedGuideBody } from '#lib/features/versioning/server-version.js'
import { docsModels, markdownRenderer } from '#lib/server/instances.js'
import {
  type DocsError,
  DocsPage,
  DocsPath,
  DocsResourceNotFoundError,
  DocsServerMeta,
  PageSource,
  PageTitle,
  SearchIndexing,
  ServerVersionScope,
} from '#lib/server/page-source.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import { absolutizeMarkdownLinks } from '#lib/shared/markdown/markdown.js'

export const entries = async () =>
  unwrapResult(await docsModels.loadServerVersions()).versions.flatMap((artifact) =>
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
      const versions = await docsModels.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      const artifactResult = DocsServerMeta.requireArtifact(page.server, versions.value)
      if (Result.isFailure(artifactResult)) return artifactResult
      const artifact = artifactResult.value

      const guide = artifact.guides.find(
        (candidate) => candidate.id === page.guideId && candidate.locale === page.lang,
      )
      if (!guide) {
        return Result.fail(
          new DocsResourceNotFoundError({
            kind: `Server ${artifact.release.version} guide`,
            id: `${page.guideId} (${page.lang})`,
          }),
        )
      }

      const prepared = versionedGuideBody(guide.body, page.lang, artifact.release.version)
      const eyebrow = `${guide.owner} · ${guide.status}`
      const notice = versionNoticeText(page.lang, artifact.release.channel)

      return Result.succeed(
        PageContent.create(
          joinBlocks([
            notice,
            eyebrow,
            guide.description,
            absolutizeMarkdownLinks(prepared, siteUrl),
          ]),
          await markdownRenderer.searchSections(prepared, page.url, guide.title, {
            intro: joinText([notice, eyebrow, guide.description]),
          }),
        ),
      )
    },
  }))
  .build()

type ServerGuidesPageSource = Val<'ServerGuidesPageSource', Record<never, never>, PageSource>
export const ServerGuidesPageSource = Val.companion<ServerGuidesPageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) => {
      const versions = await docsModels.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      return Result.sequence(
        versions.value.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, versions.value)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return artifact.guides.map((guide) => {
            const lang = Lang.seal(guide.locale)
            const title = PageTitle.seal(guide.title)
            if (Result.isFailure(title)) return title

            const url = DocsPath.seal(
              resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', {
                lang,
                version,
                slug: guideRouteSlug(guide),
              }),
            )
            if (Result.isFailure(url)) return url

            return Result.succeed(
              ServerGuidePage.dyn<DocsPage>(
                ServerGuidePage.seal({
                  url: url.value,
                  lang,
                  title: title.value,
                  llmsScope,
                  search: SearchIndexing.forPage(
                    guide.id !== 'server.overview',
                    searchScope,
                    title.value,
                  ),
                  server,
                  guideId: ServerGuideId.seal(guide.id),
                }),
              ),
            )
          })
        }),
      )
    },
  }))
  .build()
