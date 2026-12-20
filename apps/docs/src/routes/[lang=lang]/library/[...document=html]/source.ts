import { resolve } from '$app/paths'
import { localizedPage } from '#lib/repository-docs.js'
import { langs } from '#lib/server/docs.js'
import { loadRepositoryDocs } from '#lib/server/model.js'
import { type DocsPage, repositoryPageContent } from '#lib/server/page-source.js'

const libraryPages = async () =>
  (await loadRepositoryDocs()).pages.filter(
    ({ owner, route, publication }) =>
      owner === 'library' && route !== 'overview' && publication !== 'private',
  )

export const entries = async () =>
  (await libraryPages()).flatMap((page) => langs.map((lang) => ({ lang, document: page.route })))

export async function findDocument(document: string) {
  const model = await loadRepositoryDocs()
  const page = (await libraryPages()).find(({ route }) => route === document)
  return page ? { page, model } : undefined
}

export async function pages(): Promise<DocsPage[]> {
  const model = await loadRepositoryDocs()
  return (await libraryPages()).flatMap((page) =>
    langs.map((lang) => {
      const url = resolve('/[lang=lang]/library/[...document=html]', { lang, document: page.route })
      const localized = localizedPage(page, lang)
      return {
        url,
        lang,
        title: localized.title,
        llmsScope: 'library',
        searchable: page.searchable,
        searchScope: 'default',
        content: () =>
          repositoryPageContent({
            page,
            pages: model.pages,
            lang,
            url,
            sourceRef: model.sourceCommit,
            fallbackNote: 'english',
          }),
      }
    }),
  )
}
