import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import type { ServerDocsArtifact, ServerDocsChannel } from '#lib/domain/server-docs.ts'
import {
  type InvalidProductVersionError,
  ProductVersion,
  type ServerVersion,
} from '#lib/domain/server-version.ts'

export type DocsServerMeta = Val<
  'DocsServerMeta',
  {
    version: ServerVersion
    productVersion: ProductVersion
    channel: ServerDocsChannel
  }
>
export const DocsServerMeta = Val.companion<DocsServerMeta>()
  .implAssoc(({ seal }) => ({
    fromArtifact: (
      artifact: ServerDocsArtifact,
    ): Result.Result<DocsServerMeta, InvalidProductVersionError> =>
      pipe(
        ProductVersion.seal(artifact.release.productVersion),
        Result.map((productVersion) =>
          seal({
            version: artifact.release.version,
            productVersion,
            channel: artifact.release.channel,
          }),
        ),
      ),
  }))
  .build()
