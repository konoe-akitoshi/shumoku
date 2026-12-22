import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import type { ApiOperation } from '#lib/domain/reference.ts'
import type { ServerDocsArtifact } from '#lib/domain/server-docs.ts'
import { serverApiOperationContent } from '#lib/features/reference/server-api/server-api.ts'
import { serverVersions } from '#lib/server/content.ts'
import { DocsPath, PageTitle } from '#lib/server/docs-path.ts'
import { langs } from '#lib/server/docs.ts'
import { type DocsError, DocsPage, PageSource } from '#lib/server/page-source.ts'
import { SearchIndexing } from '#lib/server/search-indexing.ts'
import { ServerVersionScope } from '#lib/server/server-version-scope.ts'

export const entries = () =>
  serverVersions.versions.flatMap((artifact) =>
    artifact.references.api.operations.flatMap((operation) =>
      langs.map((lang) => ({ lang, version: artifact.release.version, operation: operation.id })),
    ),
  )

type ServerApiOperationPage = Val<
  'ServerApiOperationPage',
  { artifact: ServerDocsArtifact; operation: ApiOperation },
  DocsPage
>
const ServerApiOperationPage = Val.companion<ServerApiOperationPage>()
  .implTrait(DocsPage, () => ({
    content: async (page) =>
      Result.succeed(
        serverApiOperationContent(
          page.lang,
          page.url,
          page.artifact.references.api.api,
          page.operation,
          page.artifact.release.channel,
        ),
      ),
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
                      artifact,
                      operation,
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
