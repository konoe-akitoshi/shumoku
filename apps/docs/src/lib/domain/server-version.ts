import { type } from 'arktype'
import { schema, Val } from 'valof'
import { unwrap } from '#lib/shared/schema.ts'

const PRODUCT_VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-beta\.\d+)?$/

/** The version of the Server itself. */
export type ProductVersion = Val<'ProductVersion', string>
export const ProductVersion = Val.companion<ProductVersion>()
  .implSeal((value, sealed): ProductVersion => {
    if (!PRODUCT_VERSION_PATTERN.test(value)) {
      throw new Error(`Invalid Server product version: ${value}`)
    }

    return sealed()
  })
  .impl(() => ({
    /** The channel a release of the version is published on. */
    channel: (version): 'beta' | 'stable' => (version.includes('-beta.') ? 'beta' : 'stable'),
    /** The git tag of the version's release. */
    tag: (version): string => `server-v${version}`,
  }))
  .build()

export const ServerVersionSchema = type('string').narrow(
  (value, ctx) =>
    value === 'next' ||
    PRODUCT_VERSION_PATTERN.test(value) ||
    ctx.mustBe('`next` or a product version'),
)
/** The version of the Server docs, as URLs name it: a product version, or `next`. */
export type ServerVersion = Val<'ServerVersion', typeof ServerVersionSchema.infer>
export const ServerVersion = Val.companion<ServerVersion>()
  .use(schema(ServerVersionSchema, unwrap))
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
