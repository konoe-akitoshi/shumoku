import { resolve } from '$app/paths'
import { gettingStartedContent, gettingStartedText } from '#lib/reference/site.js'
import { langEntries, langs } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import { type DocsPage, selectedServerUrl } from '#lib/server/page-source.js'
import type { Lang } from '#lib/site.js'

export const entries = langEntries

export async function pageData(lang: Lang) {
  const versions = await loadServerVersions()
  const labels = gettingStartedText(lang)
  return {
    url: resolve('/[lang=lang]/getting-started', { lang }),
    labels,
    serverPath: selectedServerUrl(versions, lang),
  }
}

export async function pages(): Promise<DocsPage[]> {
  const versions = await loadServerVersions()
  return langs.map((lang) => {
    const url = resolve('/[lang=lang]/getting-started', { lang })
    const labels = gettingStartedText(lang)
    const server = selectedServerUrl(versions, lang)
    return {
      url,
      lang,
      title: labels.title,
      llmsScope: 'overview',
      searchable: true,
      searchScope: 'default',
      content: () =>
        gettingStartedContent(lang, url, {
          library: resolve('/[lang=lang]/library', { lang }),
          cli: resolve('/[lang=lang]/cli', { lang }),
          server,
        }),
    }
  })
}
