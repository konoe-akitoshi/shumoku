import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { repositoryDocs } from '#lib/server/content.js'
import { repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, findDocument } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, document } }) => {
  const page = findDocument(document)
  if (!page) error(404)
  const doc = unwrapResult(
    await repositoryDocument(page, repositoryDocs.pages, lang, repositoryDocs.sourceCommit),
  )
  return {
    layout: layoutContext({
      lang,
      title: doc.title,
      description: doc.description,
      pathname: resolve('/[lang=lang]/library/[...document=html]', { lang, document }),
    }),
    document: doc,
  }
}
