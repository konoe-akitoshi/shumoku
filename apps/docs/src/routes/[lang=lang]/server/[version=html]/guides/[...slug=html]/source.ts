import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { ServerGuideArtifact } from '#lib/domain/server-docs.js'
import { Lang, siteUrl } from '#lib/domain/site.js'
import {
  joinBlocks,
  joinText,
  PageContent,
  versionNoticeText,
} from '#lib/features/reference/format.js'
import { serverVersions } from '#lib/server/content.js'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { markdownRenderer } from '#lib/server/markdown-renderer.js'
import {
  type DocsError,
  DocsPage,
  DocsResourceNotFoundError,
  PageSource,
} from '#lib/server/page-source.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'
import { DocsServerMeta } from '#lib/server/server-meta.js'
import { ServerVersionScope } from '#lib/server/server-version-scope.js'
import { absolutizeMarkdownLinks } from '#lib/shared/markdown/markdown.js'

export const entries = () =>
  serverVersions.versions.flatMap((artifact) =>
    artifact.guides.map((guide) => ({
      lang: Lang.seal(guide.locale),
      version: artifact.release.version,
      slug: ServerGuideArtifact.routeSlug(guide),
    })),
  )

type ServerGuideId = Val<'ServerGuideId', string>
const ServerGuideId = Val.companion<ServerGuideId>().build()

type ServerGuidePage = Val<'ServerGuidePage', { guideId: ServerGuideId }, DocsPage>
const ServerGuidePage = Val.companion<ServerGuidePage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const artifactResult = DocsServerMeta.requireArtifact(page.server, serverVersions)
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

      const prepared = ServerGuideArtifact.versionedBody(guide, artifact.release.version)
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
    pages: (_self) =>
      Result.sequence(
        serverVersions.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, serverVersions)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return artifact.guides.map((guide) => {
            const lang = Lang.seal(guide.locale)
            return pipe(
              Result.sequence({
                title: PageTitle.seal(guide.title),
                url: DocsPath.seal(
                  resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', {
                    lang,
                    version,
                    slug: ServerGuideArtifact.routeSlug(guide),
                  }),
                ),
              }),
              Result.map(({ title, url }) =>
                ServerGuidePage.dyn<DocsPage>(
                  ServerGuidePage.seal({
                    url,
                    lang,
                    title,
                    llmsScope,
                    search: SearchIndexing.forPage(
                      guide.id !== 'server.overview',
                      searchScope,
                      title,
                    ),
                    server,
                    guideId: ServerGuideId.seal(guide.id),
                  }),
                ),
              ),
            )
          })
        }),
      ),
  }))
  .build()
