import { resolve } from '$app/paths'
import { absolutizeMarkdownLinks, markdownSearchSections } from '#lib/markdown.js'
import { fallbackNoteText, joinBlocks, joinText } from '#lib/reference/format.js'
import { libraryOverviewText } from '#lib/reference/site.js'
import { localizedPage, prepareRepositoryMarkdown } from '#lib/repository-docs.js'
import { langEntries, langs } from '#lib/server/docs.js'
import { loadCoreReference, loadRepositoryDocs, loadYamlReference } from '#lib/server/model.js'
import { absoluteSiteUrl, type DocsPage } from '#lib/server/page-source.js'
import { siteUrl } from '#lib/site.js'

export const entries = langEntries

export async function libraryOverviewModel() {
  const [core, yaml, repositoryDocs] = await Promise.all([
    loadCoreReference(),
    loadYamlReference(),
    loadRepositoryDocs(),
  ])
  const overview = repositoryDocs.pages.find(({ id }) => id === 'library-overview')
  if (!overview) throw new Error('The Library overview is missing from repository documents')
  return { core, yaml, repositoryDocs, overview }
}

export async function pages(): Promise<DocsPage[]> {
  const { core, yaml, repositoryDocs, overview } = await libraryOverviewModel()
  return langs.map((lang) => {
    const url = resolve('/[lang=lang]/library', { lang })
    const labels = libraryOverviewText(lang, yaml.sections.length, core.symbols.length)
    return {
      url,
      lang,
      title: labels.title,
      llmsScope: 'library',
      searchable: true,
      searchScope: 'default',
      content: async () => {
        const localized = localizedPage(overview, lang)
        const prepared = prepareRepositoryMarkdown(
          overview,
          repositoryDocs.pages,
          lang,
          repositoryDocs.sourceCommit,
          { stripTitle: true },
        )
        const fallback = localized.fallback ? fallbackNoteText(lang, 'english') : undefined
        const yamlHref = resolve('/[lang=lang]/library/yaml', { lang })
        const apiHref = resolve('/[lang=lang]/library/api', { lang })
        const referenceList = [
          `- [**${labels.yaml}**](${absoluteSiteUrl(yamlHref)}) — ${labels.yamlDescription}`,
          `- [**${labels.api}**](${absoluteSiteUrl(apiHref)}) — ${labels.apiDescription}`,
        ].join('\n')
        return {
          markdown: joinBlocks([
            '@shumoku packages',
            labels.description,
            fallback,
            absolutizeMarkdownLinks(prepared, siteUrl),
            `## ${labels.reference}`,
            referenceList,
          ]),
          sections: await markdownSearchSections(prepared, url, labels.title, {
            intro: joinText(['@shumoku packages', labels.description, fallback]),
            outro: joinText([
              labels.reference,
              labels.yaml,
              labels.yamlDescription,
              labels.api,
              labels.apiDescription,
            ]),
          }),
        }
      },
    }
  })
}
