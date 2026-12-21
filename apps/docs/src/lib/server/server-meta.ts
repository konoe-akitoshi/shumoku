import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import {
  type ServerDocsArtifact,
  type ServerDocsChannel,
  ServerVersionsModel,
} from '#lib/domain/server-docs.js'
import {
  type InvalidProductVersionError,
  ProductVersion,
  ServerVersion,
} from '#lib/features/versioning/server-version.js'

export class MissingServerMetaError extends ErrorFactory({
  name: 'MissingServerMetaError',
  message: 'Server page is missing server metadata',
}) {}

export class ServerArtifactNotFoundError extends ErrorFactory({
  name: 'ServerArtifactNotFoundError',
  message: ({ version }) => `Server artifact not found: ${version}`,
  fields: ErrorFactory.fields<{ version: string }>(),
}) {}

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
            version: ServerVersion.seal(artifact.release.version),
            productVersion,
            channel: artifact.release.channel,
          }),
        ),
      ),
    requireArtifact: (
      server: DocsServerMeta | undefined,
      versions: ServerVersionsModel,
    ): Result.Result<ServerDocsArtifact, MissingServerMetaError | ServerArtifactNotFoundError> => {
      if (!server) return Result.fail(new MissingServerMetaError())
      const artifact = ServerVersionsModel.find(versions, server.version)
      if (!artifact)
        return Result.fail(new ServerArtifactNotFoundError({ version: server.version }))

      return Result.succeed(artifact)
    },
  }))
  .build()
