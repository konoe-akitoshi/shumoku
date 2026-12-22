import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { error } from '@sveltejs/kit'
import { repositoryDocs } from '#lib/server/content.ts'
import { RepositoryDocument } from '#lib/server/docs.ts'
import { DocsLayoutData } from '#lib/server/layout.ts'
import { serverArtifact } from '#lib/server/server-docs.ts'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries, publishedServerPage } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, version, document } }) => {
  const { artifact, server } = serverArtifact(version)
  const page = artifact.pages.find((item) => item.route === document && publishedServerPage(item))
  if (!page) error(404)
  const doc = Result.unwrap(
    await RepositoryDocument.render(page, {
      pages: [...repositoryDocs.pages.filter(({ owner }) => owner !== 'server'), ...artifact.pages],
      lang,
      sourceRef: artifact.release.tag ?? artifact.release.sourceCommit,
      serverVersion: server.routeVersion,
    }),
  )
  return {
    layout: DocsLayoutData.forPage({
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
