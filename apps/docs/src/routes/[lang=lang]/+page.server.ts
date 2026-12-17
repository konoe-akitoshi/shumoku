import { serverVersionPath } from '#lib/server-version.js'
import { langEntries } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadServerVersions } from '#lib/server/model.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = langEntries

const text = {
  en: {
    title: 'Build network diagrams from code and live data',
    description:
      'Choose the Shumoku product you want to use. Reference pages stay synchronized with the code that implements them.',
    start: 'Get started',
    startDescription: 'Choose a workflow and create your first topology.',
    library: 'Library',
    libraryDescription: 'Define topology YAML and render SVG, HTML, or PNG from TypeScript.',
    cli: 'CLI',
    cliDescription: 'Render and automate topology files from a terminal or CI.',
    server: 'Server',
    serverDescription: 'Install, operate, and integrate the self-hosted topology application.',
    project: 'Project overview',
    projectDescription:
      'Read the repository README, architecture, philosophy, and contribution guides.',
  },
  ja: {
    title: 'コードとライブデータからネットワーク構成図を作る',
    description:
      '利用したいShumoku製品から選んでください。リファレンスは実装コードと同期して生成されます。',
    start: 'はじめに',
    startDescription: '目的に合う使い方を選び、最初のTopologyを作成します。',
    library: 'ライブラリ',
    libraryDescription: 'Topology YAMLを定義し、TypeScriptからSVG、HTML、PNGを描画します。',
    cli: 'CLI',
    cliDescription: 'terminalやCIからTopologyファイルを描画・自動化します。',
    server: 'Server',
    serverDescription: 'セルフホスト型Topologyアプリケーションを導入・運用・連携します。',
    project: 'プロジェクト概要',
    projectDescription: 'repository README、設計、思想、コントリビューション情報を確認します。',
  },
}

export const load: PageServerLoad = async ({ params: { lang }, url }) => ({
  layout: await layoutContext({
    lang,
    title: 'Shumoku',
    description: text[lang].description,
    pathname: url.pathname,
  }),
  text: text[lang],
  serverPath: serverVersionPath(await loadServerVersions(), lang),
})
