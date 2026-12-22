import { RepositoryRoute } from '#lib/server/repository-route.ts'
import type { EntryGenerator, PageServerLoad } from './$types'
import { LIBRARY_DOCUMENTS, entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = ({ params: { lang, document } }) =>
  RepositoryRoute.load(LIBRARY_DOCUMENTS, lang, document)
