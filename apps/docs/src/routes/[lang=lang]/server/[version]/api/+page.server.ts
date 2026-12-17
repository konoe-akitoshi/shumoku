import { layoutContext } from '#lib/server/layout.js'
import { serverArtifact, versionEntries } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = versionEntries

export const load: PageServerLoad = async ({ params: { lang, version }, url }) => {
  const { artifact, server } = await serverArtifact(version)
  const { api, operations } = artifact.references.api
  return {
    layout: await layoutContext({
      lang,
      title: lang === 'en' ? 'Server API' : 'Server APIリファレンス',
      description: `${operations.length} OpenAPI operations`,
      pathname: url.pathname,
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
    basePath: `/${lang}/server/${version}/api`,
  }
}
