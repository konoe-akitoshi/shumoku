import { resolve } from '$app/paths'
import { yamlReferenceLabels } from '#lib/features/reference/yaml/yaml.js'
import { layoutContext } from '#lib/server/layout.js'
import { docsRuntime, unwrapResult } from '#lib/server/runtime.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang } }) => {
  const model = unwrapResult(await docsRuntime.models.loadYamlReference())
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
