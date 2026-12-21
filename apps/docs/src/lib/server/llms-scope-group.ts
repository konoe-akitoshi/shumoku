import { type Dyn, Val } from 'valof'
import type { Lang } from '#lib/domain/site.js'
import type { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { type FullLlmsScope, LlmsScope, type LlmsScopeSlug } from '#lib/server/llms.js'
import type { DocsPage } from '#lib/server/page-source.js'

export type LlmsPageEntry = Val<'LlmsPageEntry', { url: DocsPath; title: PageTitle }>
export const LlmsPageEntry = Val.companion<LlmsPageEntry>().build()

export type LlmsScopeGroup = Val<
  'LlmsScopeGroup',
  {
    lang: Lang
    scope: LlmsScope
    slug: LlmsScopeSlug
    fullScope: FullLlmsScope
    pages: LlmsPageEntry[]
  }
>
export const LlmsScopeGroup = Val.companion<LlmsScopeGroup>()
  .implAssoc(({ seal }) => ({
    groupPages: (pages: readonly Dyn<DocsPage>[]): readonly LlmsScopeGroup[] => {
      const grouped = new Map<
        FullLlmsScope,
        {
          lang: Lang
          scope: LlmsScope
          slug: LlmsScopeSlug
          fullScope: FullLlmsScope
          pages: LlmsPageEntry[]
        }
      >()
      for (const page of pages) {
        const { lang, llmsScope: scope, url, title } = page.value
        const slug = LlmsScope.slug(scope)
        const fullScope = LlmsScope.fullScope(scope, lang)
        const entry = LlmsPageEntry.seal({ url, title })
        const existing = grouped.get(fullScope)
        if (existing) {
          existing.pages.push(entry)
        } else {
          grouped.set(fullScope, { lang, scope, slug, fullScope, pages: [entry] })
        }
      }
      return [...grouped.values()]
        .map((group) => seal(group))
        .sort((left, right) => left.fullScope.localeCompare(right.fullScope))
    },
  }))
  .build()
