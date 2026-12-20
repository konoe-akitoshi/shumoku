import { resolve } from '$app/paths'
import { localizedPage } from '#lib/repository-docs.js'
import { langs } from '#lib/server/docs.js'
import { loadRepositoryDocs } from '#lib/server/model.js'
import { type DocsPage, repositoryPageContent } from '#lib/server/page-source.js'

const projectPages = async () =>
  (await loadRepositoryDocs()).pages.filter(
    ({ owner, publication }) => owner === 'project' && publication !== 'private',
  )

export const entries = async () =>
  (await projectPages()).flatMap((page) => langs.map((lang) => ({ lang, document: page.route })))

export async function findDocument(document: string) {
  const model = await loadRepositoryDocs()
  const page = (await projectPages()).find(({ route }) => route === document)
  return page ? { page, model } : undefined
}

export async function pages(): Promise<DocsPage[]> {
  const model = await loadRepositoryDocs()
  return (await projectPages()).flatMap((page) =>
    langs.map((lang) => {
      const url = resolve('/[lang=lang]/[...document=html]', { lang, document: page.route })
      const localized = localizedPage(page, lang)
      return {
        url,
        lang,
        title: localized.title,
        llmsScope: 'overview',
        searchable: page.searchable,
        searchScope: 'default',
        content: () =>
          repositoryPageContent({
            page,
            pages: model.pages,
            lang,
            url,
            sourceRef: model.sourceCommit,
            fallbackNote: 'document',
          }),
      }
    }),
  )
}
