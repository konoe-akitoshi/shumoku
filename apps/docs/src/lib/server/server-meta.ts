import { Val } from 'valof'
import type { ServerDocsArtifact, ServerDocsChannel } from '#lib/domain/server-docs.ts'
import { ProductVersion, type ServerVersion } from '#lib/domain/server-version.ts'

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
    fromArtifact: ({ release }: ServerDocsArtifact): DocsServerMeta =>
      seal({
        version: release.version,
        productVersion: ProductVersion.seal(release.productVersion),
        channel: release.channel,
      }),
  }))
  .build()
