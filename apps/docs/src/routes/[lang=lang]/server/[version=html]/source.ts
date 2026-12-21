import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { ServerDocsArtifact, ServerGuideArtifact } from '#lib/domain/server-docs.js'
import { siteUrl, SiteUrl } from '#lib/domain/site.js'
import {
  joinBlocks,
  joinText,
  PageContent,
  versionNoticeText,
} from '#lib/features/reference/format.js'
import { serverEyebrow, serverOverviewText } from '#lib/features/reference/site.js'
import { serverVersions } from '#lib/server/content.js'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { langs } from '#lib/server/docs.js'
import { markdownRenderer } from '#lib/server/markdown-renderer.js'
import {
  type DocsError,
  DocsPage,
  DocsResourceNotFoundError,
  PageSource,
} from '#lib/server/page-source.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'
import { versionEntries } from '#lib/server/server-docs.js'
import { DocsServerMeta } from '#lib/server/server-meta.js'
import { ServerVersionScope } from '#lib/server/server-version-scope.js'
import { absolutizeMarkdownLinks } from '#lib/shared/markdown/markdown.js'

export const entries = versionEntries

type ServerOverviewPage = Val<'ServerOverviewPage', Record<never, never>, DocsPage>
const ServerOverviewPage = Val.companion<ServerOverviewPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const artifactResult = DocsServerMeta.requireArtifact(page.server, serverVersions)
      if (Result.isFailure(artifactResult)) return artifactResult
      const artifact = artifactResult.value

      const version = artifact.release.version
      const guides = ServerDocsArtifact.localizedGuides(artifact, page.lang)
      const overview = guides.find(({ id }) => id === 'server.overview')
      if (!overview) {
        return Result.fail(
          new DocsResourceNotFoundError({
            kind: 'Server overview guide',
            id: `${version} (${page.lang})`,
          }),
        )
      }

      const otherGuides = guides.filter(({ id }) => id !== 'server.overview')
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

type ServerOverviewPageSource = Val<'ServerOverviewPageSource', Record<never, never>, PageSource>
export const ServerOverviewPageSource = Val.companion<ServerOverviewPageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(
        serverVersions.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, serverVersions)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return langs.map((lang) => {
            const guides = ServerDocsArtifact.localizedGuides(artifact, lang)
            const overview = guides.find(({ id }) => id === 'server.overview')
            if (!overview) {
              return Result.fail(
                new DocsResourceNotFoundError({
                  kind: 'Server overview guide',
                  id: `${version} (${lang})`,
                }),
              )
            }

            const text = serverOverviewText(lang, artifact.release.productVersion)
            return pipe(
              Result.sequence({
                title: PageTitle.seal(text.title),
                url: DocsPath.seal(
                  resolve('/[lang=lang]/server/[version=html]', { lang, version }),
                ),
              }),
              Result.map(({ title, url }) =>
                ServerOverviewPage.dyn<DocsPage>(
                  ServerOverviewPage.seal({
                    url,
                    lang,
                    title,
                    llmsScope,
                    search: SearchIndexing.Indexed.create({
                      scope: searchScope,
                      heading: title,
                    }),
                    server,
                  }),
                ),
              ),
            )
          })
        }),
      ),
  }))
  .build()
