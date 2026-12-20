import { resolve } from '$app/paths'
import { Val } from 'valof'
import { yamlReferenceContent, yamlReferenceLabels } from '#lib/reference/yaml.js'
import { langEntries, langs } from '#lib/server/docs.js'
import {
  DocsPage,
  DocsPath,
  LlmsScope,
  PageSource,
  PageTitle,
  SearchIndexing,
} from '#lib/server/page-source.js'
import { docsRuntime } from '#lib/server/runtime.js'

export const entries = langEntries

type YamlReferencePage = Val<'YamlReferencePage', Record<never, never>, DocsPage>
const YamlReferencePage = Val.companion<YamlReferencePage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => {
      const yaml = await docsRuntime.models.loadYamlReference()
      return yamlReferenceContent(page.lang, page.url, yaml)
    },
  }))
  .build()

type YamlReferencePageSource = Val<'YamlReferencePageSource', Record<never, never>, PageSource>
export const YamlReferencePageSource = Val.companion<YamlReferencePageSource>()
  .implTrait(PageSource, () => ({
    pages: async (_self) =>
      langs.map((lang) => {
        const labels = yamlReferenceLabels(lang)
        const title = PageTitle.seal(labels.title)
        return YamlReferencePage.dyn<DocsPage>(
          YamlReferencePage.seal({
            url: DocsPath.seal(resolve('/[lang=lang]/library/yaml', { lang })),
            lang,
            title,
            llmsScope: LlmsScope.Library.create({}),
            search: SearchIndexing.defaultIndexed(title),
            server: undefined,
          }),
        )
      }),
  }))
  .build()
