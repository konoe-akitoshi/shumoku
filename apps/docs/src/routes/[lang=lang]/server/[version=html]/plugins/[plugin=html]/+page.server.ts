import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { layoutContext } from '#lib/server/layout.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, version, plugin: type } }) => {
  const { artifact, server } = await serverArtifact(version)
  const plugin = artifact.references.plugins.plugins.find((candidate) => candidate.type === type)
  if (!plugin) error(404)
  return {
    layout: await layoutContext({
      lang,
      title: plugin.displayName,
      description: plugin.description || `${plugin.displayName} data source plugin`,
      pathname: resolve('/[lang=lang]/server/[version=html]/plugins/[plugin=html]', {
        lang,
        version,
        plugin: type,
      }),
      server,
      sourceUrl: plugin.source.url,
    }),
    plugin,
  }
}
