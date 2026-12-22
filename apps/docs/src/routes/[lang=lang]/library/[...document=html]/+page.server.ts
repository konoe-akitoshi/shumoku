import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { error } from '@sveltejs/kit'
import { repositoryDocs } from '#lib/server/content.ts'
import { RepositoryDocument } from '#lib/server/docs.ts'
import { DocsLayoutData } from '#lib/server/layout.ts'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, findDocument } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, document } }) => {
  const page = findDocument(document)
  if (!page) error(404)
  const doc = Result.unwrap(
    await RepositoryDocument.render(page, {
      pages: repositoryDocs.pages,
      lang,
      sourceRef: repositoryDocs.sourceCommit,
    }),
  )
  return {
    layout: DocsLayoutData.forPage({
      lang,
      title: doc.title,
      description: doc.description,
      pathname: resolve('/[lang=lang]/library/[...document=html]', { lang, document }),
    }),
    document: doc,
  }
}
