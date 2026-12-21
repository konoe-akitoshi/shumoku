import { Enum, Val } from 'valof'
import type { ServerDocsChannel } from '#lib/domain/server-docs.js'
import type { Lang } from '#lib/domain/site.js'
import type { DocsServerMeta } from '#lib/server/server-meta.js'

export type LlmsScopeSlug = Val<'LlmsScopeSlug', string>
export const LlmsScopeSlug = Val.companion<LlmsScopeSlug>().build()

export type FullLlmsScope = Val<'FullLlmsScope', string>
export const FullLlmsScope = Val.companion<FullLlmsScope>().build()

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
    slug: (scope): LlmsScopeSlug =>
      LlmsScope.match(scope, {
        Overview: () => LlmsScopeSlug.seal('overview'),
        Cli: () => LlmsScopeSlug.seal('cli'),
        Library: () => LlmsScopeSlug.seal('library'),
        Server: ({ server }) => LlmsScopeSlug.seal(`server/${server.version}`),
      }),
    fullScope: (scope, lang: Lang): FullLlmsScope =>
      FullLlmsScope.seal(`${lang}/${LlmsScope.slug(scope)}`),
    channel: (scope): ServerDocsChannel | undefined =>
      LlmsScope.match(scope, {
        Server: ({ server }) => server.channel,
        _: () => undefined,
      }),
  }))
  .build()
