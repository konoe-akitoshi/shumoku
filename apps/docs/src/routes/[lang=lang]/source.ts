import { resolve } from '$app/paths'
import { homeContent, homeText } from '#lib/reference/site.js'
import { langEntries, langs } from '#lib/server/docs.js'
import { loadServerVersions } from '#lib/server/model.js'
import { type DocsPage, selectedServerUrl } from '#lib/server/page-source.js'
import { type Lang, siteName } from '#lib/site.js'

export const entries = langEntries

export async function pageData(lang: Lang) {
  const versions = await loadServerVersions()
  const text = homeText(lang)
  return {
    url: resolve('/[lang=lang]', { lang }),
    text,
    serverPath: selectedServerUrl(versions, lang),
  }
}

export async function pages(): Promise<DocsPage[]> {
  const versions = await loadServerVersions()
  return langs.map((lang) => {
    const url = resolve('/[lang=lang]', { lang })
    const text = homeText(lang)
    const server = selectedServerUrl(versions, lang)
    return {
      url,
      lang,
      title: siteName,
      pageTitle: text.title,
      llmsScope: 'overview',
      searchable: true,
      searchScope: 'default',
      content: () =>
        homeContent(lang, url, {
          gettingStarted: resolve('/[lang=lang]/getting-started', { lang }),
          library: resolve('/[lang=lang]/library', { lang }),
          cli: resolve('/[lang=lang]/cli', { lang }),
          server,
          overview: resolve('/[lang=lang]/[...document=html]', { lang, document: 'overview' }),
        }),
    }
  })
}
