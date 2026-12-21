import { resolve } from '$app/paths'
import { yamlReferenceLabels } from '#lib/features/reference/yaml/yaml.js'
import { yamlReference } from '#lib/server/content.js'
import { DocsLayoutData } from '#lib/server/layout.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = ({ params: { lang } }) => {
  const labels = yamlReferenceLabels(lang)
  return {
    layout: DocsLayoutData.forPage({
      lang,
      title: labels.title,
      description: labels.description,
      pathname: resolve('/[lang=lang]/library/yaml', { lang }),
      sourceUrl: yamlReference.source.url,
    }),
    labels,
    model: yamlReference,
  }
}
