import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import type { ServerDocsArtifact, ServerVersionsModel } from '#lib/domain/server-docs.ts'
import type { InvalidProductVersionError } from '#lib/domain/server-version.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { SearchScope } from '#lib/server/search-indexing.ts'
import { DocsServerMeta } from '#lib/server/server-meta.ts'

export type ServerVersionScope = Val<
  'ServerVersionScope',
  {
    server: DocsServerMeta
    searchScope: SearchScope
    llmsScope: LlmsScope
  }
>
export const ServerVersionScope = Val.companion<ServerVersionScope>()
  .implAssoc(({ seal }) => ({
    fromArtifact: (
      artifact: ServerDocsArtifact,
      versions: ServerVersionsModel,
    ): Result.Result<ServerVersionScope, InvalidProductVersionError> =>
      pipe(
        DocsServerMeta.fromArtifact(artifact),
        Result.map((server) =>
          seal({
            server,
            searchScope: SearchScope.fromServerArtifact(artifact, versions),
            llmsScope: LlmsScope.Server.create({ server }),
          }),
        ),
      ),
    /** Calls `pages` with each Server version and the scope its pages share, and joins the results. */
    flatMapVersions: <T, E>(
      versions: ServerVersionsModel,
      pages: (
        artifact: ServerDocsArtifact,
        scope: ServerVersionScope,
      ) => ReadonlyArray<Result.Result<T, E>>,
    ): Result.Result<T[], E | InvalidProductVersionError> =>
      Result.sequence(
        versions.versions.flatMap(
          (artifact): ReadonlyArray<Result.Result<T, E | InvalidProductVersionError>> => {
            const scope = ServerVersionScope.fromArtifact(artifact, versions)
            if (Result.isFailure(scope)) return [scope]

            return pages(artifact, scope.value)
          },
        ),
      ),
  }))
  .build()
