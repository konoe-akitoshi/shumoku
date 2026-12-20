import { resolve } from '$app/paths'
import { serverApiIndexLabels } from '#lib/features/reference/server-api/server-api.js'
import { layoutContext } from '#lib/server/layout.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, version } }) => {
  const { artifact, server } = await serverArtifact(version)
  const { api, operations } = artifact.references.api
  const labels = serverApiIndexLabels(lang, operations.length)
  const basePath = resolve('/[lang=lang]/server/[version=html]/api', { lang, version })
  return {
    layout: await layoutContext({
      lang,
      title: labels.title,
      description: `${operations.length} OpenAPI operations`,
      pathname: basePath,
      server,
    }),
    api: { title: api.title, version: api.version },
    operations: operations.map(({ id, method, path, summary, tags }) => ({
      id,
      method,
      path,
      summary,
      tags,
    })),
    basePath,
  }
}
