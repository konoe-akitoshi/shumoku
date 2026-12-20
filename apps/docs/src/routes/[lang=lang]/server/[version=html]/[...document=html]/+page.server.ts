import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { docsRuntime, unwrapResult } from '#lib/server/runtime.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, publishedServerPage } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, version, document } }) => {
  const { artifact, server } = await serverArtifact(version)
  const page = artifact.pages.find(
    ({ route, publication }) => route === document && publishedServerPage(route, publication),
  )
  if (!page) error(404)
  const repositoryDocs = unwrapResult(await docsRuntime.models.loadRepositoryDocs())
  const doc = unwrapResult(
    await repositoryDocument(
      page,
      [...repositoryDocs.pages.filter(({ owner }) => owner !== 'server'), ...artifact.pages],
      lang,
      artifact.release.tag ?? artifact.release.sourceCommit,
      version,
    ),
  )
  return {
    layout: await layoutContext({
      lang,
      title: doc.title,
      description: doc.description,
      pathname: resolve('/[lang=lang]/server/[version=html]/[...document=html]', {
        lang,
        version,
        document,
      }),
      server,
    }),
    document: doc,
  }
}
