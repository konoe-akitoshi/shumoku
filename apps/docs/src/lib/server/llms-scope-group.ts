import { type Dyn, Val } from 'valof'
import type { Lang } from '#lib/domain/site.ts'
import type { DocsPath, PageTitle } from '#lib/server/docs-path.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import type { DocsPage } from '#lib/server/page-source.ts'

export type LlmsPageEntry = Val<'LlmsPageEntry', { url: DocsPath; title: PageTitle }>
export const LlmsPageEntry = Val.companion<LlmsPageEntry>().build()

export type LlmsScopeGroup = Val<
  'LlmsScopeGroup',
  {
    lang: Lang
    scope: LlmsScope
    slug: string
    fullScope: string
    pages: LlmsPageEntry[]
  }
>
export const LlmsScopeGroup = Val.companion<LlmsScopeGroup>()
  .implAssoc(({ seal }) => ({
    groupPages: (pages: readonly Dyn<DocsPage>[]): readonly LlmsScopeGroup[] =>
      [...Map.groupBy(pages, ({ value }) => LlmsScope.fullScope(value.llmsScope, value.lang))]
        .flatMap(([fullScope, members]) => {
          const first = members[0]
          if (!first) return []

          const { lang, llmsScope: scope } = first.value

          return [
            seal({
              lang,
              scope,
              slug: LlmsScope.slug(scope),
              fullScope,
              pages: members.map(({ value: { url, title } }) => LlmsPageEntry.seal({ url, title })),
            }),
          ]
        })
        .sort((left, right) => left.fullScope.localeCompare(right.fullScope)),
  }))
  .build()
