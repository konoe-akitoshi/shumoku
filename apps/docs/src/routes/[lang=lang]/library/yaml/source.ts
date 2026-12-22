import { resolve } from '$app/paths'
import { type Dyn, Val } from 'valof'
import { Lang } from '#lib/domain/site.ts'
import { yamlReferenceContent, yamlReferenceLabels } from '#lib/features/reference/yaml/yaml.ts'
import { yamlReference } from '#lib/server/content.ts'
import { langEntries } from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { DocsPage } from '#lib/server/page-source.ts'

export const entries = langEntries

type YamlReferencePage = Val<'YamlReferencePage', Record<never, never>, DocsPage>
const YamlReferencePage = Val.companion<YamlReferencePage>()
  .implTrait(DocsPage, () => ({
    content: async (page) => yamlReferenceContent(page.lang, page.url, yamlReference),
  }))
  .build()

export function yamlReferencePages(): Dyn<DocsPage>[] {
  return Lang.all().map((lang) =>
    YamlReferencePage.dyn<DocsPage>(
      YamlReferencePage.seal(
        DocsPage.fields({
          lang,
          path: resolve('/[lang=lang]/library/yaml', { lang }),
          title: yamlReferenceLabels(lang).title,
          llmsScope: LlmsScope.Library.create({}),
        }),
      ),
    ),
  )
}
