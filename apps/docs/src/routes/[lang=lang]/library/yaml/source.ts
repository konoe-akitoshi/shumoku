import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import { yamlReferenceContent, yamlReferenceLabels } from '#lib/features/reference/yaml/yaml.ts'
import { yamlReference } from '#lib/server/content.ts'
import { langEntries, langs } from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'

export const entries = langEntries

type YamlReferencePage = Val<'YamlReferencePage', Record<never, never>, DocsPage>
const YamlReferencePage = Val.companion<YamlReferencePage>()
  .implTrait(DocsPage, () => ({
    content: async (page) =>
      Result.succeed(yamlReferenceContent(page.lang, page.url, yamlReference)),
  }))
  .build()

export function yamlReferencePages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  return Result.sequence(langs, (lang) =>
    pipe(
      DocsPage.fields({
        lang,
        path: resolve('/[lang=lang]/library/yaml', { lang }),
        title: yamlReferenceLabels(lang).title,
        llmsScope: LlmsScope.Library.create({}),
      }),
      Result.map((fields) => YamlReferencePage.dyn<DocsPage>(YamlReferencePage.seal(fields))),
    ),
  )
}
