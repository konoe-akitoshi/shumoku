import { resolve } from '$app/paths'
import { yamlReferenceContent, yamlReferenceLabels } from '#lib/reference/yaml.js'
import { langEntries, langs } from '#lib/server/docs.js'
import { loadYamlReference } from '#lib/server/model.js'
import type { DocsPage } from '#lib/server/page-source.js'

export const entries = langEntries

export async function pages(): Promise<DocsPage[]> {
  const yaml = await loadYamlReference()
  return langs.map((lang) => {
    const url = resolve('/[lang=lang]/library/yaml', { lang })
    const labels = yamlReferenceLabels(lang)
    return {
      url,
      lang,
      title: labels.title,
      llmsScope: 'library',
      searchable: true,
      searchScope: 'default',
      content: () => yamlReferenceContent(lang, url, yaml),
    }
  })
}
