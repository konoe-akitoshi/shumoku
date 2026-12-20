import { resolve } from '$app/paths'
import { localizedPage } from '#lib/repository-docs.js'
import { langs } from '#lib/server/docs.js'
import { loadRepositoryDocs } from '#lib/server/model.js'
import { type DocsPage, repositoryPageContent } from '#lib/server/page-source.js'

const editorPages = async () =>
  (await loadRepositoryDocs()).pages.filter(
    ({ owner, publication }) => owner === 'editor' && publication !== 'private',
  )

const routeParam = (route: string) => (route === 'overview' ? '' : route)

export const entries = async () =>
  (await editorPages()).flatMap((page) =>
    langs.map((lang) => ({ lang, document: routeParam(page.route) })),
  )

export async function findDocument(document: string) {
  const model = await loadRepositoryDocs()
  const page = (await editorPages()).find(({ route }) => routeParam(route) === document)
  return page ? { page, model } : undefined
}

export async function pages(): Promise<DocsPage[]> {
  const model = await loadRepositoryDocs()
  return (await editorPages()).flatMap((page) =>
    langs.map((lang) => {
      const url = resolve('/[lang=lang]/editor/[...document=html]', {
        lang,
        document: routeParam(page.route),
      })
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
