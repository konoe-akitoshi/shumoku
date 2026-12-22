import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { DocsLayoutData } from '#lib/server/layout.ts'
import { serverArtifact } from '#lib/server/server-docs.ts'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = ({ params: { lang, version, operation: id } }) => {
  const { artifact, server } = serverArtifact(version)
  const operation = artifact.references.api.operations.find((candidate) => candidate.id === id)
  if (!operation) error(404)
  return {
    layout: DocsLayoutData.forPage({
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
