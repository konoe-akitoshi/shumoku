import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'
import * as v from 'valibot'
import { Val } from 'valof'
import { parseWithContext, type SealInput, type SchemaParseError } from '#lib/shared/valibot.ts'

const PRODUCT_VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-beta\.\d+)?$/

export class InvalidProductVersionError extends ErrorFactory({
  name: 'InvalidProductVersionError',
  message: ({ value }) => `Invalid Server product version: ${value}`,
  fields: ErrorFactory.fields<{ value: string }>(),
}) {}

/** The version of the Server itself. */
export type ProductVersion = Val<'ProductVersion', string>
export const ProductVersion = Val.companion<ProductVersion>()
  .implSeal((value, seal): Result.Result<ProductVersion, InvalidProductVersionError> => {
    if (!PRODUCT_VERSION_PATTERN.test(value)) {
      return Result.fail(new InvalidProductVersionError({ value }))
    }

    return Result.succeed(seal(value))
  })
  .impl(() => ({
    /** The channel a release of the version is published on. */
    channel: (version): 'beta' | 'stable' => (version.includes('-beta.') ? 'beta' : 'stable'),
    /** The git tag of the version's release. */
    tag: (version): string => `server-v${version}`,
  }))
  .build()

const ServerVersionSchema = v.pipe(
  v.string(),
  v.check(
    (value) => value === 'next' || PRODUCT_VERSION_PATTERN.test(value),
    'must be `next` or a product version',
  ),
)
/** The version of the Server docs, as URLs name it: a product version, or `next`. */
export type ServerVersion = Val<'ServerVersion', v.InferOutput<typeof ServerVersionSchema>>
export const ServerVersion = Val.companion<ServerVersion>()
  .implSeal(
    (
      value: SealInput<typeof ServerVersionSchema>,
      seal,
    ): Result.Result<ServerVersion, SchemaParseError> =>
      pipe(parseWithContext(ServerVersionSchema, value, 'ServerVersion'), Result.map(seal)),
  )
  .impl(() => ({
    isNext: (version): boolean => version === 'next',
    /** Orders `version` before `other` when negative: a beta before its release, all before `next`. */
    compare: (version, other: ServerVersion): number => {
      const left = orderKey(version)
      const right = orderKey(other)
      const index = left.findIndex((part, position) => part !== right[position])

      return index === -1 ? 0 : (left[index] ?? 0) - (right[index] ?? 0)
    },
  }))
  .build()

function orderKey(version: string): number[] {
  if (version === 'next') return [Number.POSITIVE_INFINITY]

  const [release = '', beta] = version.split('-beta.')

  return [
    ...release.split('.').map(Number),
    beta === undefined ? Number.POSITIVE_INFINITY : Number(beta),
  ]
}
