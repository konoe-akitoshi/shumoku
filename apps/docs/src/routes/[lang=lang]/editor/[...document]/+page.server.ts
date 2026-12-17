import { error } from '@sveltejs/kit'
import { langs, repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadRepositoryDocs } from '#lib/server/model.js'
import type { EntryGenerator, PageServerLoad } from './$types'

const projectPages = async () =>
  (await loadRepositoryDocs()).pages.filter(
    ({ owner, publication }) => owner === 'editor' && publication !== 'private',
  )

export const entries: EntryGenerator = async () =>
  (await projectPages()).flatMap((page) =>
    langs.map((lang) => ({ lang, document: page.route === 'overview' ? '' : page.route })),
  )

export const load: PageServerLoad = async ({ params: { lang, document }, url }) => {
  const model = await loadRepositoryDocs()
  const page = (await projectPages()).find(
    ({ route }) => (route === 'overview' ? '' : route) === (document ?? ''),
  )
  if (!page) error(404)
  const doc = await repositoryDocument(page, model.pages, lang, model.sourceCommit)
  return {
    layout: await layoutContext({
      lang,
      title: doc.title,
      description: doc.description,
      pathname: url.pathname,
      searchable: page.searchable,
    }),
    document: doc,
  }
}
