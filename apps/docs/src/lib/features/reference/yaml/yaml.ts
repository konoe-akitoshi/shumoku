import { PageContent } from '#lib/domain/page-content.ts'
import type { YamlReferenceModel } from '#lib/domain/reference.ts'
import type { Lang } from '#lib/domain/site.ts'
import { joinBlocks, mdTable } from '#lib/shared/markdown/blocks.ts'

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
): PageContent {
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
  return PageContent.single({
    url,
    title: labels.title,
    blocks: [
      eyebrow,
      `[${labels.source}](${model.source.url})`,
      labels.fallback,
      labels.description,
      ...sectionBlocks,
      `## ${labels.example}`,
      `\`\`\`yaml\n${model.example.contents}\n\`\`\``,
      `\`${model.example.file}\``,
    ],
    text: [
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
    ],
  })
}
