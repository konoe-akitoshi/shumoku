import { resolve } from '$app/paths'
import { pluginIndexLabels } from '#lib/features/reference/plugins/plugins.js'
import { layoutContext } from '#lib/server/layout.js'
import { serverArtifact } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'
import { entries as sourceEntries } from './source'

export const entries: EntryGenerator = sourceEntries

export const load: PageServerLoad = async ({ params: { lang, version } }) => {
  const { artifact, server } = await serverArtifact(version)
  const { plugins } = artifact.references.plugins
  const labels = pluginIndexLabels(lang, plugins.length)
  const basePath = resolve('/[lang=lang]/server/[version=html]/plugins', { lang, version })
  return {
    layout: await layoutContext({
      lang,
      title: labels.title,
      description: `${plugins.length} data source plugins`,
      pathname: basePath,
      server,
    }),
    plugins: plugins.map(({ type, displayName, capabilities }) => ({
      type,
      displayName,
      capabilities,
    })),
    basePath,
  }
}
