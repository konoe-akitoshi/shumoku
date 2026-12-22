import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { type ServerDocsArtifact, ServerGuideArtifact } from '#lib/domain/server-docs.ts'
import { Lang, siteUrl } from '#lib/domain/site.ts'
import {
  joinBlocks,
  joinText,
  PageContent,
  versionNoticeText,
} from '#lib/features/reference/format.ts'
import { serverVersions } from '#lib/server/content.ts'
import { markdownRenderer } from '#lib/server/markdown-renderer.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'
import { absolutizeMarkdownLinks } from '#lib/shared/markdown/markdown.ts'

export const entries = () =>
  serverVersions.versions.flatMap((artifact) =>
    artifact.guides.map((guide) => ({
      lang: Lang.seal(guide.locale),
      version: artifact.release.version,
      slug: ServerGuideArtifact.routeSlug(guide),
    })),
  )

type ServerGuidePage = Val<
  'ServerGuidePage',
  { artifact: ServerDocsArtifact; guide: ServerGuideArtifact },
  DocsPage
>
const ServerGuidePage = Val.companion<ServerGuidePage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const { artifact, guide } = page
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

export function serverGuidePages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return ServerVersionScope.flatMapVersions(serverVersions, (artifact, scope) =>
    artifact.guides.map((guide) => {
      const lang = Lang.seal(guide.locale)

      return pipe(
        DocsPage.fields({
          ...scope,
          lang,
          path: resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', {
            lang,
            version: artifact.release.version,
            slug: ServerGuideArtifact.routeSlug(guide),
          }),
          title: guide.title,
          searchable: guide.id !== 'server.overview',
        }),
        Result.map((fields) =>
          ServerGuidePage.dyn<DocsPage>(ServerGuidePage.seal({ ...fields, artifact, guide })),
        ),
      )
    }),
  )
}
