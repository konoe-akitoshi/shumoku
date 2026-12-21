import { resolve } from '$app/paths'
import { yamlReferenceLabels } from '#lib/features/reference/yaml/yaml.js'
import { docsModels } from '#lib/server/instances.js'
import { layoutContext } from '#lib/server/layout.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const model = unwrapResult(await docsModels.loadYamlReference())
  const labels = yamlReferenceLabels(lang)
  return {
    layout: await layoutContext({
      lang,
      title: labels.title,
      description: labels.description,
      pathname: resolve('/[lang=lang]/library/yaml', { lang }),
      sourceUrl: model.source.url,
    }),
    labels,
    model,
  }
}
