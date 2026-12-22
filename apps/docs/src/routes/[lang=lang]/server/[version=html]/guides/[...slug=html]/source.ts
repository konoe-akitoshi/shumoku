import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { versionNoticeText } from '#lib/domain/notices.ts'
import { type ServerDocsArtifact, ServerGuideArtifact } from '#lib/domain/server-docs.ts'
import { Lang } from '#lib/domain/site.ts'
import { serverVersions } from '#lib/server/content.ts'
import { markdownPageContent } from '#lib/server/docs.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'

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
    content: async ({ artifact, guide, lang, url }) =>
      Result.succeed(
        await markdownPageContent({
          url,
          title: guide.title,
          intro: [
            versionNoticeText(lang, artifact.release.channel),
            `${guide.owner} · ${guide.status}`,
            guide.description,
          ],
          body: ServerGuideArtifact.versionedBody(guide, artifact.release.version),
        }),
      ),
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
