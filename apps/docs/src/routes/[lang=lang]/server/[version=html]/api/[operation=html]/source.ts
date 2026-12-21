import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { type Dyn, Val } from 'valof'
import { serverApiOperationContent } from '#lib/features/reference/server-api/server-api.js'
import { langs } from '#lib/server/docs.js'
import { docsModels } from '#lib/server/instances.js'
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

export const entries = async () =>
  unwrapResult(await docsModels.loadServerVersions()).versions.flatMap((artifact) =>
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
      const versions = await docsModels.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      const artifactResult = DocsServerMeta.requireArtifact(page.server, versions.value)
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
    pages: async (_self) => {
      const versions = await docsModels.loadServerVersions()
      if (Result.isFailure(versions)) return versions

      return Result.sequence(
        versions.value.versions.flatMap<Result.Result<Dyn<DocsPage>, DocsError>>((artifact) => {
          const version = artifact.release.version
          const scope = ServerVersionScope.fromArtifact(artifact, versions.value)
          if (Result.isFailure(scope)) return [scope]
          const { server, searchScope, llmsScope } = scope.value
          return artifact.references.api.operations.flatMap((operation) =>
            langs.map((lang) => {
              const title = PageTitle.seal(operation.summary)
              if (Result.isFailure(title)) return title

              const url = DocsPath.seal(
                resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
                  lang,
                  version,
                  operation: operation.id,
                }),
              )
              if (Result.isFailure(url)) return url

              return Result.succeed(
                ServerApiOperationPage.dyn<DocsPage>(
                  ServerApiOperationPage.seal({
                    url: url.value,
                    lang,
                    title: title.value,
                    llmsScope,
                    search: SearchIndexing.Indexed.create({
                      scope: searchScope,
                      heading: title.value,
                    }),
                    server,
                    operationId: ApiOperationId.seal(operation.id),
                  }),
                ),
              )
            }),
          )
        }),
      )
    },
  }))
  .build()
