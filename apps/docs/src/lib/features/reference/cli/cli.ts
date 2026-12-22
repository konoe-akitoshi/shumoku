import { PageContent } from '#lib/domain/page-content.ts'
import { type CliCommand, CliOption, type CliReferenceModel } from '#lib/domain/reference.ts'
import type { Lang } from '#lib/domain/site.ts'
import { mdTable } from '#lib/shared/markdown/blocks.ts'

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

export function cliCommandContent(
  lang: Lang,
  url: string,
  model: CliReferenceModel,
  command: CliCommand,
): PageContent {
  const labels = cliCommandLabels(lang)
  const eyebrow = `${model.package.name} · ${model.package.version} · command`
  const inputLine = `\`${command.input.name}\` — ${command.input.description.join(' ')}`
  const optionRows = command.options.map((option) => {
    const values = option.choices?.join(' | ') ?? option.type
    const defaultValue = option.defaultValue === false ? '—' : String(option.defaultValue ?? '—')
    return [
      `\`${CliOption.label(option)}\``,
      option.description,
      `\`${values}\``,
      `\`${defaultValue}\``,
    ]
  })
  return PageContent.single({
    url,
    title: command.usage,
    blocks: [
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
    ],
    text: [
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
        CliOption.label(option),
        option.description,
        option.choices?.join(' | ') ?? option.type,
        option.defaultValue === false ? '—' : String(option.defaultValue ?? '—'),
      ]),
      labels.examples,
      ...command.examples,
      model.source.file,
    ],
  })
}
