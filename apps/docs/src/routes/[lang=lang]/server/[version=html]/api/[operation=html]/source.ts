import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { serverApiOperationContent } from '#lib/features/reference/server-api/server-api.js'
import { serverVersions } from '#lib/server/content.js'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { langs } from '#lib/server/docs.js'
import {
  type DocsError,
  DocsPage,
  DocsResourceNotFoundError,
  PageSource,
} from '#lib/server/page-source.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'
import { DocsServerMeta } from '#lib/server/server-meta.js'
import { ServerVersionScope } from '#lib/server/server-version-scope.js'

export const entries = () =>
  serverVersions.versions.flatMap((artifact) =>
    artifact.references.api.operations.flatMap((operation) =>
      langs.map((lang) => ({ lang, version: artifact.release.version, operation: operation.id })),
    ),
  )

type ApiOperationId = Val<'ApiOperationId', string>
const ApiOperationId = Val.companion<ApiOperationId>().build()

type ServerApiOperationPage = Val<
  'ServerApiOperationPage',
  { operationId: ApiOperationId },
  DocsPage
>
const ServerApiOperationPage = Val.companion<ServerApiOperationPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const artifactResult = DocsServerMeta.requireArtifact(page.server, serverVersions)
      if (Result.isFailure(artifactResult)) return artifactResult
      const artifact = artifactResult.value

      const operation = artifact.references.api.operations.find(({ id }) => id === page.operationId)
      if (!operation) {
        return Result.fail(
          new DocsResourceNotFoundError({
            kind: `Server ${artifact.release.version} API operation`,
            id: page.operationId,
          }),
        )
      }

      return Result.succeed(
        serverApiOperationContent(
          page.lang,
          page.url,
          artifact.references.api.api,
          operation,
          artifact.release.channel,
        ),
      )
    },
  }))
  .build()

type ServerApiOperationPageSource = Val<
  'ServerApiOperationPageSource',
  Record<never, never>,
  PageSource
>
export const ServerApiOperationPageSource = Val.companion<ServerApiOperationPageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(
        serverVersions.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, serverVersions)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return artifact.references.api.operations.flatMap((operation) =>
            langs.map((lang) => {
              return pipe(
                Result.sequence({
                  title: PageTitle.seal(operation.summary),
                  url: DocsPath.seal(
                    resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
                      lang,
                      version,
                      operation: operation.id,
                    }),
                  ),
                }),
                Result.map(({ title, url }) =>
                  ServerApiOperationPage.dyn<DocsPage>(
                    ServerApiOperationPage.seal({
                      url,
                      lang,
                      title,
                      llmsScope,
                      search: SearchIndexing.Indexed.create({
                        scope: searchScope,
                        heading: title,
                      }),
                      server,
                      operationId: ApiOperationId.seal(operation.id),
                    }),
                  ),
                ),
              )
            }),
          )
        }),
      ),
  }))
  .build()
