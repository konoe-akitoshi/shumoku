import { serverVersionPath } from '#lib/server-version.js'
import { langEntries } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadServerVersions } from '#lib/server/model.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = langEntries

const labels = {
  en: {
    title: 'Getting started',
    description: 'Choose how you want to use Shumoku.',
    intro: 'Shumoku provides a library, a CLI, a monitoring Server, and a visual Editor.',
    library: 'Library',
    libraryDescription: 'Build topology generation into a TypeScript application.',
    cli: 'CLI',
    cliDescription: 'Render YAML or JSON topology files from a terminal or CI.',
    server: 'Server',
    serverDescription: 'Deploy topology-based monitoring and connect live data sources.',
    editor: 'Editor',
    editorDescription: 'Design topologies visually in the separate Editor application.',
    playground: 'Playground',
    playgroundDescription: 'Try Shumoku without installing anything.',
  },
  ja: {
    title: 'はじめに',
    description: 'Shumokuをどの形で利用するか選びます。',
    intro: 'Shumokuにはライブラリ、CLI、監視Server、ビジュアルEditorがあります。',
    library: 'ライブラリ',
    libraryDescription: 'TypeScriptアプリケーションへトポロジー生成を組み込みます。',
    cli: 'CLI',
    cliDescription: 'YAMLまたはJSONをterminalやCIから描画します。',
    server: 'Server',
    serverDescription: 'トポロジー監視環境を構築し、実データソースを接続します。',
    editor: 'Editor',
    editorDescription: '独立したEditorアプリでトポロジーを視覚的に設計します。',
    playground: 'Playground',
    playgroundDescription: 'インストールせずにShumokuを試します。',
  },
}

export const load: PageServerLoad = async ({ params: { lang }, url }) => ({
  layout: await layoutContext({
    lang,
    title: labels[lang].title,
    description: labels[lang].description,
    pathname: url.pathname,
  }),
  labels: labels[lang],
  serverPath: serverVersionPath(await loadServerVersions(), lang),
})
