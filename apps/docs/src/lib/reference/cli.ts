import type { CliCommand, CliOption, CliReferenceModel } from '#lib/docs-model.js'
import type { Lang } from '#lib/site.js'
import { type GeneratedPageContent, joinBlocks, mdTable, singleSection } from './format'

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
