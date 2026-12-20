import { resolve } from '$app/paths'
import { coreIndexContent, coreIndexLabels } from '#lib/reference/core.js'
import { langEntries, langs } from '#lib/server/docs.js'
import { loadCoreReference } from '#lib/server/model.js'
import type { DocsPage } from '#lib/server/page-source.js'

export const entries = langEntries

export async function pages(): Promise<DocsPage[]> {
  const core = await loadCoreReference()
  return langs.map((lang) => {
    const url = resolve('/[lang=lang]/library/api', { lang })
    const labels = coreIndexLabels(lang, core.symbols.length)
    return {
      url,
      lang,
      title: labels.title,
      llmsScope: 'library',
      searchable: true,
      searchScope: 'default',
      content: () =>
        coreIndexContent(lang, url, core, (symbol) =>
          resolve('/[lang=lang]/library/api/[symbol=html]', { lang, symbol }),
        ),
    }
  })
}
