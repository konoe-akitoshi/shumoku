import type {
  ApiOperation,
  CliCommand,
  CliOption,
  CliReferenceModel,
  PackageReferenceModel,
  PluginField,
  PluginReference,
  PluginsReferenceModel,
  ReferenceSymbol,
  ServerDocsArtifact,
  ServerDocsChannel,
  ServerReferenceModel,
  YamlReferenceModel,
} from './docs-model'
import type { SearchSection } from './search'
import { type Lang, siteUrl } from './site'

export interface GeneratedPageContent {
  markdown: string
  sections: SearchSection[]
}

function absoluteUrl(pathOrUrl: string): string {
  return new URL(pathOrUrl, siteUrl).href
}

function escapeCell(value: string): string {
  return value.replaceAll('|', '\\|').replace(/\s*\n\s*/g, ' ')
}

function mdTable(headers: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  const head = `| ${headers.map(escapeCell).join(' | ')} |`
  const rule = `| ${headers.map(() => '---').join(' | ')} |`
  const body = rows.map((row) => `| ${row.map(escapeCell).join(' | ')} |`)
  return [head, rule, ...body].join('\n')
}

export function joinBlocks(blocks: ReadonlyArray<string | undefined | false>): string {
  return blocks
    .filter((block): block is string => typeof block === 'string' && block.trim().length > 0)
    .join('\n\n')
}

export function joinText(parts: ReadonlyArray<string | undefined | false>): string {
  return parts
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function singleSection(
  url: string,
  title: string,
  parts: ReadonlyArray<string | undefined | false>,
): SearchSection[] {
  return [{ url, title, text: joinText(parts) }]
}

/** Notice shown on non-stable Server version pages; shared with `VersionNotice.svelte`. */
export function versionNoticeText(lang: Lang, channel: ServerDocsChannel): string | undefined {
  if (channel === 'stable') return undefined
  if (channel === 'beta') {
    return lang === 'ja'
      ? 'このドキュメントはServerのプレリリース版を対象としています。'
      : 'This documentation describes a prerelease Server build.'
  }
  return lang === 'ja'
    ? 'このドキュメントは開発中のServerを対象としています。'
    : 'This documentation describes the Server currently in development.'
}

/** Language fallback banner copy; shared with `RepositoryArticle.svelte` and landing pages. */
export function fallbackNoteText(
  lang: Lang,
  kind: 'document' | 'english' = 'document',
): string | undefined {
  if (kind === 'english') {
    return lang === 'ja' ? '日本語版はまだありません。英語の原文を表示しています。' : undefined
  }
  return lang === 'ja'
    ? 'この文書の日本語版はまだありません。原文を表示しています。'
    : 'This document is currently available in Japanese only.'
}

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
): GeneratedPageContent {
  const text = homeText(lang)
  const cards = [
    { label: text.start, description: text.startDescription, href: paths.gettingStarted },
    { label: text.library, description: text.libraryDescription, href: paths.library },
    { label: text.cli, description: text.cliDescription, href: paths.cli },
    { label: text.server, description: text.serverDescription, href: paths.server },
    { label: text.project, description: text.projectDescription, href: paths.overview },
  ]
  return {
    markdown: joinBlocks([
      'Shumoku documentation',
      text.title,
      text.description,
      cards
        .map((card) => `- [**${card.label}**](${absoluteUrl(card.href)}) — ${card.description}`)
        .join('\n'),
    ]),
    sections: singleSection(url, text.title, [
      'Shumoku documentation',
      text.description,
      ...cards.flatMap((card) => [card.label, card.description]),
    ]),
  }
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
): GeneratedPageContent {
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
  return {
    markdown: joinBlocks([
      labels.intro,
      cards
        .map((card) => `- [**${card.label}**](${absoluteUrl(card.href)}) — ${card.description}`)
        .join('\n'),
    ]),
    sections: singleSection(url, labels.title, [
      labels.intro,
      ...cards.flatMap((card) => [card.label, card.description]),
    ]),
  }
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

/** Server version landing page copy (`/[lang=lang]/server/[version]`). */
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

/** CLI command reference labels; shared with `CliCommand.svelte`. */
export function cliCommandLabels(lang: Lang) {
  return lang === 'en'
    ? {
        fallback: '',
        input: 'Input',
        options: 'Options',
        option: 'Option',
        description: 'Description',
        values: 'Values',
        defaultValue: 'Default',
        examples: 'Examples',
        source: 'Command source',
      }
    : {
        fallback: 'CLIの説明は英語のtyped command modelをcanonical sourceとして表示しています。',
        input: '入力',
        options: 'オプション',
        option: 'オプション',
        description: '説明',
        values: '値',
        defaultValue: '既定値',
        examples: '例',
        source: 'コマンドソース',
      }
}

export function cliOptionLabel(option: CliOption): string {
  const long = `--${option.name}${option.valueName ? ` <${option.valueName}>` : ''}`
  return option.short ? `-${option.short}, ${long}` : long
}

export function cliCommandContent(
  lang: Lang,
  url: string,
  model: CliReferenceModel,
  command: CliCommand,
): GeneratedPageContent {
  const labels = cliCommandLabels(lang)
  const eyebrow = `${model.package.name} · ${model.package.version} · command`
  const inputLine = `\`${command.input.name}\` — ${command.input.description.join(' ')}`
  const optionRows = command.options.map((option) => {
    const values = option.choices?.join(' | ') ?? option.type
    const defaultValue = option.defaultValue === false ? '—' : String(option.defaultValue ?? '—')
    return [
      `\`${cliOptionLabel(option)}\``,
      option.description,
      `\`${values}\``,
      `\`${defaultValue}\``,
    ]
  })
  return {
    markdown: joinBlocks([
      eyebrow,
      `[${labels.source}](${model.source.url})`,
      labels.fallback,
      command.summary,
      `## ${labels.input}`,
      inputLine,
      `## ${labels.options}`,
      mdTable([labels.option, labels.description, labels.values, labels.defaultValue], optionRows),
      `## ${labels.examples}`,
      `\`\`\`bash\n${command.examples.join('\n')}\n\`\`\``,
      `[\`${model.source.file}\`](${model.source.url})`,
    ]),
    sections: singleSection(url, command.usage, [
      eyebrow,
      labels.source,
      labels.fallback,
      command.summary,
      labels.input,
      command.input.name,
      '—',
      ...command.input.description,
      labels.options,
      labels.option,
      labels.description,
      labels.values,
      labels.defaultValue,
      ...command.options.flatMap((option) => [
        cliOptionLabel(option),
        option.description,
        option.choices?.join(' | ') ?? option.type,
        option.defaultValue === false ? '—' : String(option.defaultValue ?? '—'),
      ]),
      labels.examples,
      ...command.examples,
      model.source.file,
    ]),
  }
}

/** Core API index labels; shared with `CoreIndex.svelte`. */
export function coreIndexLabels(lang: Lang, count: number) {
  return lang === 'en'
    ? {
        title: 'TypeScript API',
        description: `${count} public functions generated from TypeScript and TSDoc.`,
        noSummary: 'No summary.',
      }
    : {
        title: 'TypeScript APIリファレンス',
        description: `TypeScriptとTSDocから生成した公開関数 ${count} 件です。`,
        noSummary: '英語の追加説明はありません。',
      }
}

export function coreIndexContent(
  lang: Lang,
  url: string,
  model: PackageReferenceModel,
  symbolHref: (name: string) => string,
): GeneratedPageContent {
  const labels = coreIndexLabels(lang, model.symbols.length)
  const eyebrow = `${model.package.name} · ${model.package.version}`
  return {
    markdown: joinBlocks([
      eyebrow,
      labels.description,
      model.symbols
        .map(
          (symbol) =>
            `- [\`${symbol.name}\`](${absoluteUrl(symbolHref(symbol.name))}) — ${symbol.summary || labels.noSummary}`,
        )
        .join('\n'),
    ]),
    sections: singleSection(url, labels.title, [
      eyebrow,
      labels.description,
      ...model.symbols.flatMap((symbol) => [symbol.name, symbol.summary || labels.noSummary]),
    ]),
  }
}

/** Core API symbol labels; shared with `CoreSymbol.svelte`. */
export function coreSymbolLabels(lang: Lang) {
  return lang === 'en'
    ? {
        fallback: '',
        parameters: 'Parameters',
        parameter: 'Parameter',
        type: 'Type',
        description: 'Description',
        defaultValue: 'Default',
        returns: 'Returns',
        source: 'Source',
        noDescription: 'No additional description.',
      }
    : {
        fallback: 'APIの説明は英語のcanonical sourceを表示しています。',
        parameters: 'パラメーター',
        parameter: '名前',
        type: '型',
        description: '説明',
        defaultValue: '既定値',
        returns: '戻り値',
        source: 'ソース',
        noDescription: '追加説明はありません。',
      }
}

export function coreSymbolContent(
  lang: Lang,
  url: string,
  model: PackageReferenceModel,
  symbol: ReferenceSymbol,
): GeneratedPageContent {
  const labels = coreSymbolLabels(lang)
  const eyebrow = `${model.package.name} · ${model.package.version} · ${symbol.kind}`
  const rows = symbol.parameters.map((parameter) => [
    `\`${parameter.name}\``,
    `\`${parameter.type}\``,
    parameter.description || labels.noDescription,
    `\`${parameter.defaultValue ?? '—'}\``,
  ])
  return {
    markdown: joinBlocks([
      eyebrow,
      `[${labels.source}](${symbol.source.url})`,
      labels.fallback,
      symbol.summary,
      `\`\`\`ts\n${symbol.signature}\n\`\`\``,
      `## ${labels.parameters}`,
      mdTable([labels.parameter, labels.type, labels.description, labels.defaultValue], rows),
      `## ${labels.returns}`,
      `\`\`\`ts\n${symbol.returns}\n\`\`\``,
      `[\`${symbol.source.file}:${symbol.source.line}\`](${symbol.source.url})`,
    ]),
    sections: singleSection(url, symbol.name, [
      eyebrow,
      labels.source,
      labels.fallback,
      symbol.summary,
      symbol.signature,
      labels.parameters,
      labels.parameter,
      labels.type,
      labels.description,
      labels.defaultValue,
      ...symbol.parameters.flatMap((parameter) => [
        parameter.name,
        parameter.type,
        parameter.description || labels.noDescription,
        parameter.defaultValue ?? '—',
      ]),
      labels.returns,
      symbol.returns,
      `${symbol.source.file}:${symbol.source.line}`,
    ]),
  }
}

/** YAML reference labels; shared with `routes/[lang=lang]/library/yaml`. */
export function yamlReferenceLabels(lang: Lang) {
  return lang === 'en'
    ? {
        title: 'YAML reference',
        description: "Fields of the network YAML, generated from the input model's types.",
        fallback: '',
        field: 'Field',
        type: 'Type',
        details: 'Description',
        required: 'Required',
        yes: 'yes',
        no: 'no',
        example: 'Executable example',
        source: 'Type source',
      }
    : {
        title: 'YAML reference',
        description: 'ネットワークの YAML に書ける欄です。入力モデルの型から生成しています。',
        fallback: '欄の説明は、正本である型のコメント（英語）をそのまま表示しています。',
        field: 'フィールド',
        type: '型',
        details: '説明',
        required: '必須',
        yes: 'はい',
        no: 'いいえ',
        example: '実行可能な例',
        source: '型のソース',
      }
}

export function yamlReferenceContent(
  lang: Lang,
  url: string,
  model: YamlReferenceModel,
): GeneratedPageContent {
  const labels = yamlReferenceLabels(lang)
  const eyebrow = '@shumoku/core · input model'
  const sectionBlocks = model.sections.map((section) =>
    joinBlocks([
      `## ${section.title}`,
      section.description,
      mdTable(
        [labels.field, labels.type, labels.details, labels.required],
        section.fields.map((field) => [
          `\`${field.name}\``,
          `\`${field.values?.join(' | ') ?? field.type}\``,
          field.description || '—',
          field.required ? labels.yes : labels.no,
        ]),
      ),
    ]),
  )
  return {
    markdown: joinBlocks([
      eyebrow,
      `[${labels.source}](${model.source.url})`,
      labels.fallback,
      labels.description,
      ...sectionBlocks,
      `## ${labels.example}`,
      `\`\`\`yaml\n${model.example.contents}\n\`\`\``,
      `\`${model.example.file}\``,
    ]),
    sections: singleSection(url, labels.title, [
      eyebrow,
      labels.source,
      labels.fallback,
      labels.description,
      ...model.sections.flatMap((section) => [
        section.title,
        section.description,
        labels.field,
        labels.type,
        labels.details,
        labels.required,
        ...section.fields.flatMap((field) => [
          field.name,
          field.values?.join(' | ') ?? field.type,
          field.description || '—',
          field.required ? labels.yes : labels.no,
        ]),
      ]),
      labels.example,
      model.example.contents,
      model.example.file,
    ]),
  }
}

/** Groups operations by their first tag while keeping first-seen tag order (ES2022-compatible). */
export function groupOperationsByTag<T extends { tags: string[] }>(
  operations: readonly T[],
): Array<[string, T[]]> {
  const grouped = operations.reduce((map, operation) => {
    const tag = operation.tags[0] ?? 'Other'
    return map.set(tag, [...(map.get(tag) ?? []), operation])
  }, new Map<string, T[]>())
  return [...grouped.entries()]
}

/** Server API index labels; shared with `ServerApiIndex.svelte`. */
export function serverApiIndexLabels(lang: Lang, count: number) {
  return lang === 'en'
    ? {
        title: 'Server API',
        description: `${count} operations generated from the OpenAPI contract.`,
      }
    : {
        title: 'Server APIリファレンス',
        description: `OpenAPI契約から生成した ${count} 件の操作です。`,
      }
}

export function serverApiIndexContent(
  lang: Lang,
  url: string,
  model: ServerReferenceModel,
  operationHref: (id: string) => string,
  channel: ServerDocsChannel,
): GeneratedPageContent {
  const labels = serverApiIndexLabels(lang, model.operations.length)
  const notice = versionNoticeText(lang, channel)
  const eyebrow = `${model.api.title} · ${model.api.version}`
  const groups = groupOperationsByTag(model.operations)
  const groupBlocks = groups.map(([tag, items]) =>
    joinBlocks([
      `## ${tag}`,
      items
        .map(
          (operation) =>
            `- [\`${operation.method} ${operation.path}\`](${absoluteUrl(operationHref(operation.id))}) — ${operation.summary}`,
        )
        .join('\n'),
    ]),
  )
  return {
    markdown: joinBlocks([notice, eyebrow, labels.description, ...groupBlocks]),
    sections: singleSection(url, labels.title, [
      notice,
      eyebrow,
      labels.description,
      ...groups.flatMap(([tag, items]) => [
        tag,
        ...items.flatMap((operation) => [operation.method, operation.path, operation.summary]),
      ]),
    ]),
  }
}

/** Server API operation labels; shared with `ServerApiOperation.svelte`. */
export function serverApiOperationLabels(lang: Lang) {
  return lang === 'en'
    ? {
        fallback: '',
        authentication: 'Authentication',
        request: 'Request body',
        required: 'required',
        responses: 'Responses',
        status: 'Status',
        description: 'Description',
        schema: 'Schema',
        source: 'OpenAPI source',
        none: 'None',
      }
    : {
        fallback: 'APIの説明は英語のOpenAPI canonical sourceを表示しています。',
        authentication: '認証',
        request: 'リクエストボディ',
        required: '必須',
        responses: 'レスポンス',
        status: 'ステータス',
        description: '説明',
        schema: 'スキーマ',
        source: 'OpenAPIソース',
        none: 'なし',
      }
}

export function serverApiOperationContent(
  lang: Lang,
  url: string,
  api: ServerReferenceModel['api'],
  operation: ApiOperation,
  channel: ServerDocsChannel,
): GeneratedPageContent {
  const labels = serverApiOperationLabels(lang)
  const notice = versionNoticeText(lang, channel)
  const eyebrow = `${api.title} · ${api.version} · ${operation.tags.join(', ')}`
  const auth =
    operation.authentication.length > 0 ? operation.authentication.join(' / ') : labels.none
  const requestText = operation.requestBody
    ? `${operation.requestBody.schema} · ${operation.requestBody.contentTypes.join(', ')}${operation.requestBody.required ? ` · ${labels.required}` : ''}`
    : undefined
  const requestMarkdown = operation.requestBody
    ? `\`${operation.requestBody.schema}\` · ${operation.requestBody.contentTypes.join(', ')}${operation.requestBody.required ? ` · ${labels.required}` : ''}`
    : undefined
  const responseRows = operation.responses.map((response) => [
    `\`${response.status}\``,
    response.description,
    `\`${response.schema ?? '—'}\``,
  ])
  return {
    markdown: joinBlocks([
      notice,
      eyebrow,
      `[${labels.source}](${operation.source.url})`,
      labels.fallback,
      `\`\`\`http\n${operation.method} ${operation.path}\n\`\`\``,
      `## ${labels.authentication}`,
      auth,
      requestMarkdown ? `## ${labels.request}\n\n${requestMarkdown}` : undefined,
      `## ${labels.responses}`,
      mdTable([labels.status, labels.description, labels.schema], responseRows),
      `[\`${operation.source.file}\`](${operation.source.url})`,
    ]),
    sections: singleSection(url, operation.summary, [
      notice,
      eyebrow,
      labels.source,
      labels.fallback,
      `${operation.method} ${operation.path}`,
      labels.authentication,
      auth,
      operation.requestBody ? labels.request : undefined,
      requestText,
      labels.responses,
      labels.status,
      labels.description,
      labels.schema,
      ...operation.responses.flatMap((response) => [
        response.status,
        response.description,
        response.schema ?? '—',
      ]),
      operation.source.file,
    ]),
  }
}

/** Plugin index labels; shared with `PluginIndex.svelte`. */
export function pluginIndexLabels(lang: Lang, count: number) {
  return lang === 'en'
    ? {
        title: 'Plugin reference',
        description: `${count} bundled data sources generated from their descriptors.`,
      }
    : {
        title: 'Pluginリファレンス',
        description: `descriptorから生成した組み込みData Source ${count}件です。`,
      }
}

export function pluginIndexContent(
  lang: Lang,
  url: string,
  model: PluginsReferenceModel,
  pluginHref: (type: string) => string,
  channel: ServerDocsChannel,
): GeneratedPageContent {
  const labels = pluginIndexLabels(lang, model.plugins.length)
  const notice = versionNoticeText(lang, channel)
  return {
    markdown: joinBlocks([
      notice,
      'Data source plugins',
      labels.description,
      model.plugins
        .map((plugin) => {
          const capabilities =
            plugin.capabilities.length > 0 ? plugin.capabilities.join(' · ') : 'manual'
          return `- [**${plugin.displayName}**](${absoluteUrl(pluginHref(plugin.type))}) — ${capabilities}`
        })
        .join('\n'),
    ]),
    sections: singleSection(url, labels.title, [
      notice,
      'Data source plugins',
      labels.description,
      ...model.plugins.flatMap((plugin) => [
        plugin.displayName,
        plugin.capabilities.length > 0 ? plugin.capabilities.join(' · ') : 'manual',
      ]),
    ]),
  }
}

/** Plugin detail labels; shared with `PluginDetail.svelte`. */
export function pluginDetailLabels(lang: Lang) {
  return lang === 'en'
    ? {
        fallback: '',
        capabilities: 'Capabilities',
        config: 'Connection configuration',
        options: 'Topology options',
        field: 'Field',
        type: 'Type',
        description: 'Description',
        defaultValue: 'Default',
        required: 'required',
        secret: 'secret',
        none: 'None',
        source: 'Source',
      }
    : {
        fallback: 'フィールドの説明は英語のcanonical descriptorを表示しています。',
        capabilities: 'Capability',
        config: '接続設定',
        options: 'Topologyオプション',
        field: 'フィールド',
        type: '型',
        description: '説明',
        defaultValue: '既定値',
        required: '必須',
        secret: 'Secret',
        none: 'なし',
        source: 'ソース',
      }
}

export function pluginFieldDescription(field: PluginField): string {
  return [field.help, field.warning, field.choices?.join(', ')].filter(Boolean).join(' ')
}

export function pluginDetailContent(
  lang: Lang,
  url: string,
  plugin: PluginReference,
  channel: ServerDocsChannel,
): GeneratedPageContent {
  const labels = pluginDetailLabels(lang)
  const notice = versionNoticeText(lang, channel)
  const eyebrow = `${plugin.type}${plugin.version ? ` · ${plugin.version}` : ''}`
  const capabilities =
    plugin.capabilities.length > 0 ? plugin.capabilities.join(' · ') : labels.none
  const groups = [
    { title: labels.config, fields: plugin.config },
    { title: labels.options, fields: plugin.options },
  ]
  const fieldFlags = (field: PluginField) =>
    [field.required ? labels.required : '', field.secret ? labels.secret : '']
      .filter(Boolean)
      .join(' · ')
  const groupBlocks = groups.map((group) =>
    joinBlocks([
      `## ${group.title}`,
      group.fields.length === 0
        ? labels.none
        : mdTable(
            [labels.field, labels.type, labels.description, labels.defaultValue],
            group.fields.map((field) => {
              const flags = fieldFlags(field)
              const details = pluginFieldDescription(field)
              return [
                flags ? `\`${field.name}\` (${flags})` : `\`${field.name}\``,
                `\`${field.type}\``,
                details ? `**${field.title}** — ${details}` : `**${field.title}**`,
                `\`${field.defaultValue ?? '—'}\``,
              ]
            }),
          ),
    ]),
  )
  return {
    markdown: joinBlocks([
      notice,
      eyebrow,
      `[${labels.source}](${plugin.source.url})`,
      labels.fallback,
      plugin.description,
      `## ${labels.capabilities}`,
      capabilities,
      ...groupBlocks,
    ]),
    sections: singleSection(url, plugin.displayName, [
      notice,
      eyebrow,
      labels.source,
      labels.fallback,
      plugin.description,
      labels.capabilities,
      capabilities,
      ...groups.flatMap((group) => [
        group.title,
        ...(group.fields.length === 0
          ? [labels.none]
          : [
              labels.field,
              labels.type,
              labels.description,
              labels.defaultValue,
              ...group.fields.flatMap((field) => [
                field.name,
                fieldFlags(field),
                field.type,
                field.title,
                pluginFieldDescription(field),
                field.defaultValue ?? '—',
              ]),
            ]),
      ]),
    ]),
  }
}
