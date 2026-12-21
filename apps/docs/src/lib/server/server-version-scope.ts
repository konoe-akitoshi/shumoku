import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import type { ServerDocsArtifact, ServerVersionsModel } from '#lib/domain/server-docs.js'
import type { InvalidProductVersionError } from '#lib/features/versioning/server-version.js'
import { LlmsScope } from '#lib/server/llms.js'
import { SearchScope } from '#lib/server/search-indexing.js'
import { DocsServerMeta } from '#lib/server/server-meta.js'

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
  }))
  .build()
