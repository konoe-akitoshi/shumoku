import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, findDocument } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, document } }) => {
  const found = await findDocument(document)
  if (!found) error(404)
  const doc = unwrapResult(
    await repositoryDocument(found.page, found.model.pages, lang, found.model.sourceCommit),
  )
  return {
    layout: await layoutContext({
      lang,
      title: doc.title,
      description: doc.description,
      pathname: resolve('/[lang=lang]/library/[...document=html]', { lang, document }),
    }),
    document: doc,
  }
}
