import { layoutContext } from '#lib/server/layout.js'
import { serverArtifact, versionEntries } from '#lib/server/server-docs.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = versionEntries

export const load: PageServerLoad = async ({ params: { lang, version }, url }) => {
  const { artifact, server } = await serverArtifact(version)
  const { plugins } = artifact.references.plugins
  return {
    layout: await layoutContext({
      lang,
      title: lang === 'en' ? 'Plugin reference' : 'Pluginリファレンス',
      description: `${plugins.length} data source plugins`,
      pathname: url.pathname,
      server,
    }),
    plugins: plugins.map(({ type, displayName, capabilities }) => ({
      type,
      displayName,
      capabilities,
    })),
    basePath: `/${lang}/server/${version}/plugins`,
  }
}
