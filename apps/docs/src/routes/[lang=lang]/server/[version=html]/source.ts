import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { ServerDocsArtifact, ServerGuideArtifact } from '#lib/domain/server-docs.ts'
import { type Lang, siteUrl, SiteUrl } from '#lib/domain/site.ts'
import {
  joinBlocks,
  joinText,
  PageContent,
  versionNoticeText,
} from '#lib/features/reference/format.ts'
import { serverEyebrow, serverOverviewText } from '#lib/features/reference/site.ts'
import { serverVersions } from '#lib/server/content.ts'
import { DocsPath } from '#lib/server/docs-path.ts'
import { langs } from '#lib/server/docs.ts'
import { markdownRenderer } from '#lib/server/markdown-renderer.ts'
import { type DocsError, DocsPage, DocsResourceNotFoundError } from '#lib/server/page-source.ts'
import { versionEntries } from '#lib/server/server-docs.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'
import { absolutizeMarkdownLinks } from '#lib/shared/markdown/markdown.ts'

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
    content: async (page) => {
      const { artifact, overview } = page
      const version = artifact.release.version
      const otherGuides = ServerDocsArtifact.localizedGuides(artifact, page.lang).filter(
        ({ id }) => id !== 'server.overview',
      )
      const text = serverOverviewText(page.lang, artifact.release.productVersion)
      const prepared = ServerGuideArtifact.versionedBody(overview, version)
      const eyebrow = serverEyebrow(artifact)
      const notice = versionNoticeText(page.lang, artifact.release.channel)
      const hrefs = Result.sequence({
        api: DocsPath.seal(
          resolve('/[lang=lang]/server/[version=html]/api', { lang: page.lang, version }),
        ),
        plugins: DocsPath.seal(
          resolve('/[lang=lang]/server/[version=html]/plugins', { lang: page.lang, version }),
        ),
      })
      if (Result.isFailure(hrefs)) return hrefs

      const apiCount = artifact.references.api.operations.length
      const pluginCount = artifact.references.plugins.plugins.length
      const docList = [
        `- [**Server API**](${SiteUrl.resolve(siteUrl, hrefs.value.api)}) — OpenAPI · ${apiCount}`,
        `- [**Plugins**](${SiteUrl.resolve(siteUrl, hrefs.value.plugins)}) — Descriptors · ${pluginCount}`,
      ].join('\n')
      const guideLinks = Result.sequence(otherGuides, (guide) =>
        pipe(
          resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', {
            lang: page.lang,
            version,
            slug: ServerGuideArtifact.routeSlug(guide),
          }),
          DocsPath.seal,
          Result.map(
            (href) =>
              `- [**${guide.title}**](${SiteUrl.resolve(siteUrl, href)}) — ${guide.description}`,
          ),
        ),
      )
      if (Result.isFailure(guideLinks)) return guideLinks

      const guideList = guideLinks.value.join('\n')

      return Result.succeed(
        PageContent.create(
          joinBlocks([
            notice,
            eyebrow,
            text.description,
            absolutizeMarkdownLinks(prepared, siteUrl),
            `## ${text.documentation}`,
            docList,
            `## ${text.guides}`,
            guideList,
          ]),
          await markdownRenderer.searchSections(prepared, page.url, text.title, {
            intro: joinText([notice, eyebrow, text.description]),
            outro: joinText([
              text.documentation,
              `Server API OpenAPI · ${apiCount}`,
              `Plugins Descriptors · ${pluginCount}`,
              text.guides,
              ...otherGuides.flatMap((guide) => [guide.title, guide.description]),
            ]),
          }),
        ),
      )
    },
  }))
  .build()

export function serverOverviewPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return ServerVersionScope.flatMapVersions<Dyn<DocsPage>, DocsError>(
    serverVersions,
    (artifact, scope) =>
      langs.map((lang) => {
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
