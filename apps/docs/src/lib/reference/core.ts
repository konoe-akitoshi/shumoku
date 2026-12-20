import type { PackageReferenceModel, ReferenceSymbol } from '#lib/docs-model.js'
import type { Lang } from '#lib/site.js'
import {
  absoluteUrl,
  type GeneratedPageContent,
  joinBlocks,
  mdTable,
  singleSection,
} from './format'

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
