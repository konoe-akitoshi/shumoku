import { Val } from 'valof'
import type { ServerDocsArtifact, ServerVersionsModel } from '#lib/domain/server-docs.ts'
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
    ): ServerVersionScope => {
      const server = DocsServerMeta.fromArtifact(artifact)

      return seal({
        server,
        searchScope: SearchScope.fromServerArtifact(artifact, versions),
        llmsScope: LlmsScope.Server.create({ server }),
      })
    },
    /** Calls `pages` with each Server version and the scope its pages share, and joins the results. */
    flatMapVersions: <T>(
      versions: ServerVersionsModel,
      pages: (artifact: ServerDocsArtifact, scope: ServerVersionScope) => readonly T[],
    ): T[] =>
      versions.versions.flatMap((artifact) =>
        pages(artifact, ServerVersionScope.fromArtifact(artifact, versions)),
      ),
  }))
  .build()
