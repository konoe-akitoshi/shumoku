// Shared version and content resolution for generated documentation.
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import type {
  ServerDocsArtifact,
  ServerDocsChannel,
  ServerVersionsModel,
} from '#lib/domain/model.js'

const PRODUCT_VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-beta\.\d+)?$/

export class InvalidProductVersionError extends ErrorFactory({
  name: 'InvalidProductVersionError',
  message: ({ value }) => `Invalid Server product version: ${value}`,
  fields: ErrorFactory.fields<{ value: string }>(),
}) {}

export type ServerVersion = Val<'ServerVersion', string>
export const ServerVersion = Val.companion<ServerVersion>().build()

export type ProductVersion = Val<'ProductVersion', string>
export const ProductVersion = Val.companion<ProductVersion>()
  .implSeal((value, seal): Result.Result<ProductVersion, InvalidProductVersionError> => {
    if (!PRODUCT_VERSION_PATTERN.test(value)) {
      return Result.fail(new InvalidProductVersionError({ value }))
    }

    return Result.succeed(seal(value))
  })
  .build()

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

      const versions = Result.sequence(
        model.versions.map(({ release }) =>
          pipe(
            ProductVersion.seal(release.productVersion),
            Result.map((entryProductVersion) =>
              ServerVersionEntry.seal({
                routeVersion: ServerVersion.seal(release.version),
                productVersion: entryProductVersion,
                channel: release.channel,
              }),
            ),
          ),
        ),
      )
      if (Result.isFailure(versions)) return versions

      return Result.succeed(
        seal({
          routeVersion: ServerVersion.seal(artifact.release.version),
          productVersion: productVersion.value,
          channel: artifact.release.channel,
          versions: versions.value,
        }),
      )
    },
  }))
  .build()
