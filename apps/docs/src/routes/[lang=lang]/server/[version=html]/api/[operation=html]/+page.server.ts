import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { layoutContext } from '#lib/server/layout.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, version, operation: id } }) => {
  const { artifact, server } = await serverArtifact(version)
  const operation = artifact.references.api.operations.find((candidate) => candidate.id === id)
  if (!operation) error(404)
  return {
    layout: await layoutContext({
      lang,
      title: operation.summary,
      description: operation.summary,
      pathname: resolve('/[lang=lang]/server/[version=html]/api/[operation=html]', {
        lang,
        version,
        operation: id,
      }),
      server,
      sourceUrl: operation.source.url,
    }),
    operation,
    apiTitle: artifact.references.api.api.title,
    apiVersion: artifact.references.api.api.version,
  }
}
