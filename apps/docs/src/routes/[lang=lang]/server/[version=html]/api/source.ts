import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import {
  serverApiIndexContent,
  serverApiIndexLabels,
} from '#lib/features/reference/server-api/server-api.js'
import { serverVersions } from '#lib/server/content.js'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { langs } from '#lib/server/docs.js'
import { type DocsError, DocsPage, PageSource } from '#lib/server/page-source.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'
import { versionEntries } from '#lib/server/server-docs.js'
import { DocsServerMeta } from '#lib/server/server-meta.js'
import { ServerVersionScope } from '#lib/server/server-version-scope.js'

export const entries = versionEntries

type ServerApiIndexPage = Val<'ServerApiIndexPage', Record<never, never>, DocsPage>
const ServerApiIndexPage = Val.companion<ServerApiIndexPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const artifactResult = DocsServerMeta.requireArtifact(page.server, serverVersions)
      if (Result.isFailure(artifactResult)) return artifactResult
      const artifact = artifactResult.value

      const version = artifact.release.version

      return Result.succeed(
        serverApiIndexContent(
          page.lang,
          page.url,
          artifact.references.api,
          (operation) =>
            resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
              lang: page.lang,
              version,
              operation,
            }),
          artifact.release.channel,
        ),
      )
    },
  }))
  .build()

type ServerApiIndexPageSource = Val<'ServerApiIndexPageSource', Record<never, never>, PageSource>
export const ServerApiIndexPageSource = Val.companion<ServerApiIndexPageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(
        serverVersions.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, serverVersions)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return langs.map((lang) => {
            const labels = serverApiIndexLabels(lang, artifact.references.api.operations.length)
            return pipe(
              Result.sequence({
                title: PageTitle.seal(labels.title),
                url: DocsPath.seal(
                  resolve('/[lang=lang]/server/[version=html]/api', { lang, version }),
                ),
              }),
              Result.map(({ title, url }) =>
                ServerApiIndexPage.dyn<DocsPage>(
                  ServerApiIndexPage.seal({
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
