import { error } from '@sveltejs/kit'
import { langs, repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadRepositoryDocs, loadServerVersions } from '#lib/server/model.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'

const published = (route: string, publication: string | undefined) =>
  route !== 'overview' && publication !== 'private'

export const entries: EntryGenerator = async () =>
  (await loadServerVersions()).versions.flatMap((artifact) =>
    artifact.pages
      .filter(({ route, publication }) => published(route, publication))
      .flatMap((page) =>
        langs.map((lang) => ({ lang, version: artifact.release.version, document: page.route })),
      ),
  )

export const load: PageServerLoad = async ({ params: { lang, version, document }, url }) => {
  const { artifact, server } = await serverArtifact(version)
  const page = artifact.pages.find(
    ({ route, publication }) => route === document && published(route, publication),
  )
  if (!page) error(404)
  const repositoryDocs = await loadRepositoryDocs()
  const doc = await repositoryDocument(
    page,
    [...repositoryDocs.pages.filter(({ owner }) => owner !== 'server'), ...artifact.pages],
    lang,
    artifact.release.tag ?? artifact.release.sourceCommit,
    version,
  )
  return {
    layout: await layoutContext({
      lang,
      title: doc.title,
      description: doc.description,
      pathname: url.pathname,
      server,
    }),
    document: doc,
  }
}
