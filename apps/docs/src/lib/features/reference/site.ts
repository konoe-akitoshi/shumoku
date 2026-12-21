import type { ServerDocsArtifact } from '#lib/domain/model.js'
import { type Lang, SiteUrl, siteUrl } from '#lib/domain/site.js'
import { joinBlocks, PageContent, singleSection } from './format'

/** Home page copy (`/[lang=lang]`). */
export function homeText(lang: Lang) {
  return lang === 'en'
    ? {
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
      }
    : {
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
      }
}

export function homeContent(
  lang: Lang,
  url: string,
  paths: {
    gettingStarted: string
    library: string
    cli: string
    server: string
    overview: string
  },
): PageContent {
  const text = homeText(lang)
  const cards = [
    { label: text.start, description: text.startDescription, href: paths.gettingStarted },
    { label: text.library, description: text.libraryDescription, href: paths.library },
    { label: text.cli, description: text.cliDescription, href: paths.cli },
    { label: text.server, description: text.serverDescription, href: paths.server },
    { label: text.project, description: text.projectDescription, href: paths.overview },
  ]
  return PageContent.create(
    joinBlocks([
      'Shumoku documentation',
      text.title,
      text.description,
      cards
        .map(
          (card) =>
            `- [**${card.label}**](${SiteUrl.resolve(siteUrl, card.href)}) — ${card.description}`,
        )
        .join('\n'),
    ]),
    singleSection(url, text.title, [
      'Shumoku documentation',
      text.description,
      ...cards.flatMap((card) => [card.label, card.description]),
    ]),
  )
}

/** Getting-started page copy (`/[lang=lang]/getting-started`). */
export function gettingStartedText(lang: Lang) {
  return lang === 'en'
    ? {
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
      }
    : {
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
      }
}

export function gettingStartedContent(
  lang: Lang,
  url: string,
  paths: { library: string; cli: string; server: string },
): PageContent {
  const labels = gettingStartedText(lang)
  const cards = [
    { label: labels.library, description: labels.libraryDescription, href: paths.library },
    { label: labels.cli, description: labels.cliDescription, href: paths.cli },
    { label: labels.server, description: labels.serverDescription, href: paths.server },
    {
      label: labels.editor,
      description: labels.editorDescription,
      href: 'https://editor.shumoku.dev/',
    },
    {
      label: labels.playground,
      description: labels.playgroundDescription,
      href: 'https://www.shumoku.dev/',
    },
  ]
  return PageContent.create(
    joinBlocks([
      labels.intro,
      cards
        .map(
          (card) =>
            `- [**${card.label}**](${SiteUrl.resolve(siteUrl, card.href)}) — ${card.description}`,
        )
        .join('\n'),
    ]),
    singleSection(url, labels.title, [
      labels.intro,
      ...cards.flatMap((card) => [card.label, card.description]),
    ]),
  )
}

/** CLI landing page copy (`/[lang=lang]/cli`). */
export function cliOverviewText(lang: Lang) {
  return {
    title: 'Shumoku CLI',
    description:
      lang === 'en'
        ? 'Render topology files from scripts, terminals, and CI.'
        : 'script、terminal、CIからトポロジーファイルを描画します。',
    commandReference: lang === 'en' ? 'Command reference' : 'コマンドリファレンス',
  }
}

/** Library landing page copy (`/[lang=lang]/library`). */
export function libraryOverviewText(lang: Lang, yamlSectionCount: number, apiSymbolCount: number) {
  return lang === 'en'
    ? {
        title: 'Library',
        description: 'Define topologies and render them from TypeScript or YAML.',
        reference: 'Reference',
        yaml: 'Topology YAML',
        yamlDescription: `${yamlSectionCount} sections generated from the input model's types.`,
        api: 'TypeScript API',
        apiDescription: `${apiSymbolCount} functions of @shumoku/renderer/static, generated from TSDoc.`,
      }
    : {
        title: 'ライブラリ',
        description: 'TypeScriptまたはYAMLからトポロジーを定義・描画します。',
        reference: 'リファレンス',
        yaml: 'Topology YAML',
        yamlDescription: `入力モデルの型から生成した ${yamlSectionCount} セクションです。`,
        api: 'TypeScript API',
        apiDescription: `TSDocから生成した@shumoku/renderer/staticの関数 ${apiSymbolCount}件です。`,
      }
}

/** Server version landing page copy (`/[lang=lang]/server/[version=html]`). */
export function serverOverviewText(lang: Lang, productVersion: string) {
  return {
    title: `Shumoku Server ${productVersion}`,
    description:
      lang === 'en'
        ? 'Version-matched guides and reference generated from the Server release.'
        : 'Serverリリースから生成した、バージョン一致のガイドとリファレンスです。',
    documentation: lang === 'en' ? 'Documentation' : 'ドキュメント',
    guides: lang === 'en' ? 'Guides' : 'ガイド',
  }
}

export function serverEyebrow(artifact: ServerDocsArtifact): string {
  return /^[0-9a-f]{40}$/.test(artifact.release.sourceCommit)
    ? `${artifact.release.channel} · ${artifact.release.sourceCommit.slice(0, 12)}`
    : artifact.release.channel
}
