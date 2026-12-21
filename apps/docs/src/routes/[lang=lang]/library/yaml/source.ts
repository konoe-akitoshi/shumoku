import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import { yamlReferenceContent, yamlReferenceLabels } from '#lib/features/reference/yaml/yaml.js'
import { yamlReference } from '#lib/server/content.js'
import { DocsPath, PageTitle } from '#lib/server/docs-path.js'
import { langEntries, langs } from '#lib/server/docs.js'
import { LlmsScope } from '#lib/server/llms.js'
import { DocsPage, PageSource } from '#lib/server/page-source.js'
import { SearchIndexing } from '#lib/server/search-indexing.js'

export const entries = langEntries

type YamlReferencePage = Val<'YamlReferencePage', Record<never, never>, DocsPage>
const YamlReferencePage = Val.companion<YamlReferencePage>()
  .implTrait(DocsPage, () => ({
    content: async (page) =>
      Result.succeed(yamlReferenceContent(page.lang, page.url, yamlReference)),
  }))
  .build()

type YamlReferencePageSource = Val<'YamlReferencePageSource', Record<never, never>, PageSource>
export const YamlReferencePageSource = Val.companion<YamlReferencePageSource>()
  .implTrait(PageSource, () => ({
    pages: (_self) =>
      Result.sequence(langs, (lang) => {
        const labels = yamlReferenceLabels(lang)
        return pipe(
          Result.sequence({
            title: PageTitle.seal(labels.title),
            url: DocsPath.seal(resolve('/[lang=lang]/library/yaml', { lang })),
          }),
          Result.map(({ title, url }) =>
            YamlReferencePage.dyn<DocsPage>(
              YamlReferencePage.seal({
                url,
                lang,
                title,
                llmsScope: LlmsScope.Library.create({}),
                search: SearchIndexing.defaultIndexed(title),
                server: undefined,
              }),
            ),
          ),
        )
      }),
  }))
  .build()
