import { error } from '@sveltejs/kit'
import { langs } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadServerVersions } from '#lib/server/model.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = async () =>
  (await loadServerVersions()).versions.flatMap((artifact) =>
    artifact.references.plugins.plugins.flatMap((plugin) =>
      langs.map((lang) => ({ lang, version: artifact.release.version, plugin: plugin.type })),
    ),
  )

export const load: PageServerLoad = async ({ params: { lang, version, plugin: type }, url }) => {
  const { artifact, server } = await serverArtifact(version)
  const plugin = artifact.references.plugins.plugins.find((candidate) => candidate.type === type)
  if (!plugin) error(404)
  return {
    layout: await layoutContext({
      lang,
      title: plugin.displayName,
      description: plugin.description || `${plugin.displayName} data source plugin`,
      pathname: url.pathname,
      server,
      sourceUrl: plugin.source.url,
    }),
    plugin,
  }
}
