import { error } from '@sveltejs/kit'
import { langs } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadServerVersions } from '#lib/server/model.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = async () =>
  (await loadServerVersions()).versions.flatMap((artifact) =>
    artifact.references.api.operations.flatMap((operation) =>
      langs.map((lang) => ({ lang, version: artifact.release.version, operation: operation.id })),
    ),
  )

export const load: PageServerLoad = async ({ params: { lang, version, operation: id }, url }) => {
  const { artifact, server } = await serverArtifact(version)
  const operation = artifact.references.api.operations.find((candidate) => candidate.id === id)
  if (!operation) error(404)
  return {
    layout: await layoutContext({
      lang,
      title: operation.summary,
      description: operation.summary,
      pathname: url.pathname,
      server,
      sourceUrl: operation.source.url,
    }),
    operation,
    apiTitle: artifact.references.api.api.title,
    apiVersion: artifact.references.api.api.version,
  }
}
