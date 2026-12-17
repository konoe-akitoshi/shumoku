import { langEntries, repositoryDocument } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadCoreReference, loadRepositoryDocs, loadYamlReference } from '#lib/server/model.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = langEntries

export const load: PageServerLoad = async ({ params: { lang }, url }) => {
  const core = await loadCoreReference()
  const yaml = await loadYamlReference()
  const repositoryDocs = await loadRepositoryDocs()
  const overview = repositoryDocs.pages.find(({ id }) => id === 'library-overview')
  if (!overview) throw new Error('The Library overview is missing from repository documents')
  const doc = await repositoryDocument(
    overview,
    repositoryDocs.pages,
    lang,
    repositoryDocs.sourceCommit,
  )
  const labels =
    lang === 'en'
      ? {
          title: 'Library',
          description: 'Define topologies and render them from TypeScript or YAML.',
          yaml: 'Topology YAML',
          yamlDescription: `${yaml.sections.length} sections generated from the input model's types.`,
          api: 'TypeScript API',
          apiDescription: `${core.symbols.length} functions of @shumoku/renderer/static, generated from TSDoc.`,
        }
      : {
          title: 'ライブラリ',
          description: 'TypeScriptまたはYAMLからトポロジーを定義・描画します。',
          yaml: 'Topology YAML',
          yamlDescription: `入力モデルの型から生成した ${yaml.sections.length} セクションです。`,
          api: 'TypeScript API',
          apiDescription: `TSDocから生成した@shumoku/renderer/staticの関数 ${core.symbols.length}件です。`,
        }
  return {
    layout: await layoutContext({
      lang,
      title: labels.title,
      description: labels.description,
      pathname: url.pathname,
    }),
    labels,
    fallback: doc.fallback,
    html: doc.html,
  }
}
