// Shared version and content resolution for generated documentation.
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import type {
  ServerDocsArtifact,
  ServerDocsChannel,
  ServerVersionsModel,
} from '#lib/domain/server-docs.ts'
import {
  type InvalidProductVersionError,
  ProductVersion,
  type ServerVersion,
} from '#lib/domain/server-version.ts'

export type ServerVersionEntry = Val<
  'ServerVersionEntry',
  {
    routeVersion: ServerVersion
    productVersion: ProductVersion
    channel: ServerDocsChannel
  }
>
export const ServerVersionEntry = Val.companion<ServerVersionEntry>().build()

export type ServerVersionContext = Val<
  'ServerVersionContext',
  {
    routeVersion: ServerVersion
    productVersion: ProductVersion
    channel: ServerDocsChannel
    versions: ServerVersionEntry[]
  }
>
export const ServerVersionContext = Val.companion<ServerVersionContext>()
  .implAssoc(({ seal }) => ({
    fromArtifact: (
      artifact: ServerDocsArtifact,
      model: ServerVersionsModel,
    ): Result.Result<ServerVersionContext, InvalidProductVersionError> => {
      const productVersion = ProductVersion.seal(artifact.release.productVersion)
      if (Result.isFailure(productVersion)) return productVersion

      const versions = Result.sequence(model.versions, ({ release }) =>
        pipe(
          ProductVersion.seal(release.productVersion),
          Result.map((entryProductVersion) =>
            ServerVersionEntry.seal({
              routeVersion: release.version,
              productVersion: entryProductVersion,
              channel: release.channel,
            }),
          ),
        ),
      )
      if (Result.isFailure(versions)) return versions

      return Result.succeed(
        seal({
          routeVersion: artifact.release.version,
          productVersion: productVersion.value,
          channel: artifact.release.channel,
          versions: versions.value,
        }),
      )
    },
  }))
  .build()
