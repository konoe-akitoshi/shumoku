import { langEntries, repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadCliReference, loadRepositoryDocs } from '#lib/server/model.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = langEntries

export const load: PageServerLoad = async ({ params: { lang }, url }) => {
  const model = await loadCliReference()
  const repositoryDocs = await loadRepositoryDocs()
  const overview = repositoryDocs.pages.find(({ id }) => id === 'cli-overview')
  if (!overview) throw new Error('The CLI overview is missing from repository documents')
  const title = 'Shumoku CLI'
  const description =
    lang === 'en'
      ? 'Render topology files from scripts, terminals, and CI.'
      : 'script、terminal、CIからトポロジーファイルを描画します。'
  const doc = await repositoryDocument(
    overview,
    repositoryDocs.pages,
    lang,
    repositoryDocs.sourceCommit,
  )
  return {
    layout: await layoutContext({ lang, title, description, pathname: url.pathname }),
    title,
    description,
    packageInfo: model.package,
    fallback: doc.fallback,
    html: doc.html,
    commands: model.commands.map(({ name, usage, summary }) => ({ name, usage, summary })),
  }
}
