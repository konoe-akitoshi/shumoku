import { Enum } from 'valof'
import type { ServerDocsChannel } from '#lib/domain/server-docs.ts'
import type { Lang } from '#lib/domain/site.ts'
import type { DocsServerMeta } from '#lib/server/server-meta.ts'

export type LlmsScope = Enum<
  'LlmsScope',
  {
    Overview: Record<never, never>
    Cli: Record<never, never>
    Library: Record<never, never>
    Server: { server: DocsServerMeta }
  }
>
export const LlmsScope = Enum.companion<LlmsScope>()
  .impl(() => ({
    slug: (scope): string =>
      LlmsScope.match(scope, {
        Overview: () => 'overview',
        Cli: () => 'cli',
        Library: () => 'library',
        Server: ({ server }) => `server/${server.version}`,
      }),
    fullScope: (scope, lang: Lang): string => `${lang}/${LlmsScope.slug(scope)}`,
    channel: (scope): ServerDocsChannel | undefined =>
      LlmsScope.match(scope, {
        Server: ({ server }) => server.channel,
        _: () => undefined,
      }),
  }))
  .build()
