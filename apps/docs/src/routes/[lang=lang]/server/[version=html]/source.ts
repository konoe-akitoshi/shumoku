import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { versionNoticeText } from '#lib/domain/notices.ts'
import { ServerDocsArtifact, ServerGuideArtifact } from '#lib/domain/server-docs.ts'
import { Lang, SiteUrl } from '#lib/domain/site.ts'
import { serverEyebrow, serverOverviewText } from '#lib/features/landing/landing.ts'
import { serverVersions } from '#lib/server/content.ts'
import { markdownPageContent, PageOutro } from '#lib/server/docs.ts'
import { type DocsError, DocsPage, DocsResourceNotFoundError } from '#lib/server/page-source.ts'
import { versionEntries } from '#lib/server/server-docs.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'

export const entries = versionEntries

export function serverOverviewGuide(
  artifact: ServerDocsArtifact,
  lang: Lang,
): Result.Result<ServerGuideArtifact, DocsResourceNotFoundError> {
  const overview = ServerDocsArtifact.localizedGuides(artifact, lang).find(
    ({ id }) => id === 'server.overview',
  )
  if (!overview) {
    return Result.fail(
      new DocsResourceNotFoundError({
        kind: 'Server overview guide',
        id: `${artifact.release.version} (${lang})`,
      }),
    )
  }

  return Result.succeed(overview)
}

type ServerOverviewPage = Val<
  'ServerOverviewPage',
  { artifact: ServerDocsArtifact; overview: ServerGuideArtifact },
  DocsPage
>
const ServerOverviewPage = Val.companion<ServerOverviewPage>()
  .implTrait(DocsPage, () => ({
    content: async ({ artifact, overview, lang, url }) => {
      const { version, productVersion, channel } = artifact.release
      const text = serverOverviewText(lang, productVersion)
      const otherGuides = ServerDocsArtifact.localizedGuides(artifact, lang).filter(
        ({ id }) => id !== 'server.overview',
      )
      const base = SiteUrl.resolve(
        SiteUrl.docs(),
        resolve('/[lang=lang]/server/[version=html]', { lang, version }),
      )
      const apiCount = artifact.references.api.operations.length
      const pluginCount = artifact.references.plugins.plugins.length

      return Result.succeed(
        await markdownPageContent({
          url,
          title: text.title,
          intro: [versionNoticeText(lang, channel), serverEyebrow(artifact), text.description],
          body: ServerGuideArtifact.versionedBody(overview, version),
          outro: PageOutro.seal({
            blocks: [
              `## ${text.documentation}`,
              [
                `- [**Server API**](${base}/api) — OpenAPI · ${apiCount}`,
                `- [**Plugins**](${base}/plugins) — Descriptors · ${pluginCount}`,
              ].join('\n'),
              `## ${text.guides}`,
              otherGuides
                .map((guide) => {
                  const href = `${base}/guides/${ServerGuideArtifact.routeSlug(guide)}`

                  return `- [**${guide.title}**](${href}) — ${guide.description}`
                })
                .join('\n'),
            ],
            text: [
              text.documentation,
              `Server API OpenAPI · ${apiCount}`,
              `Plugins Descriptors · ${pluginCount}`,
              text.guides,
              ...otherGuides.flatMap((guide) => [guide.title, guide.description]),
            ],
          }),
        }),
      )
    },
  }))
  .build()

export function serverOverviewPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return ServerVersionScope.flatMapVersions<Dyn<DocsPage>, DocsError>(
    serverVersions,
    (artifact, scope) =>
      Lang.all().map((lang) => {
        const version = artifact.release.version
        const overview = serverOverviewGuide(artifact, lang)
        if (Result.isFailure(overview)) return overview

        return pipe(
          DocsPage.fields({
            ...scope,
            lang,
            path: resolve('/[lang=lang]/server/[version=html]', { lang, version }),
            title: serverOverviewText(lang, artifact.release.productVersion).title,
          }),
          Result.map((fields) =>
            ServerOverviewPage.dyn<DocsPage>(
              ServerOverviewPage.seal({ ...fields, artifact, overview: overview.value }),
            ),
          ),
        )
      }),
  )
}
