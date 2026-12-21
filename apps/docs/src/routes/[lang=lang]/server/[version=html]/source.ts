import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { type Dyn, Val } from 'valof'
import { ServerDocsArtifact, ServerGuideArtifact } from '#lib/domain/model.js'
import { siteUrl, SiteUrl } from '#lib/domain/site.js'
import {
  joinBlocks,
  joinText,
  PageContent,
  versionNoticeText,
} from '#lib/features/reference/format.js'
import { serverEyebrow, serverOverviewText } from '#lib/features/reference/site.js'
import { serverVersions } from '#lib/server/content.js'
import { langs } from '#lib/server/docs.js'
import { markdownRenderer } from '#lib/server/markdown-renderer.js'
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
import { versionEntries } from '#lib/server/server-docs.js'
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
      const apiHref = DocsPath.seal(
        resolve('/[lang=lang]/server/[version=html]/api', { lang: page.lang, version }),
      )
      if (Result.isFailure(apiHref)) return apiHref

      const pluginsHref = DocsPath.seal(
        resolve('/[lang=lang]/server/[version=html]/plugins', { lang: page.lang, version }),
      )
      if (Result.isFailure(pluginsHref)) return pluginsHref

      const apiCount = artifact.references.api.operations.length
      const pluginCount = artifact.references.plugins.plugins.length
      const docList = [
        `- [**Server API**](${SiteUrl.resolve(siteUrl, apiHref.value)}) — OpenAPI · ${apiCount}`,
        `- [**Plugins**](${SiteUrl.resolve(siteUrl, pluginsHref.value)}) — Descriptors · ${pluginCount}`,
      ].join('\n')
      const guideLinks = Result.sequence(
        otherGuides.map((guide) => {
          const href = DocsPath.seal(
            resolve('/[lang=lang]/server/[version=html]/guides/[...slug=html]', {
              lang: page.lang,
              version,
              slug: ServerGuideArtifact.routeSlug(guide),
            }),
          )
          if (Result.isFailure(href)) return href

          return Result.succeed(
            `- [**${guide.title}**](${SiteUrl.resolve(siteUrl, href.value)}) — ${guide.description}`,
          )
        }),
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
            const title = PageTitle.seal(text.title)
            if (Result.isFailure(title)) return title

            const url = DocsPath.seal(
              resolve('/[lang=lang]/server/[version=html]', { lang, version }),
            )
            if (Result.isFailure(url)) return url

            return Result.succeed(
              ServerOverviewPage.dyn<DocsPage>(
                ServerOverviewPage.seal({
                  url: url.value,
                  lang,
                  title: title.value,
                  llmsScope,
                  search: SearchIndexing.Indexed.create({
                    scope: searchScope,
                    heading: title.value,
                  }),
                  server,
                }),
              ),
            )
          })
        }),
      ),
  }))
  .build()
