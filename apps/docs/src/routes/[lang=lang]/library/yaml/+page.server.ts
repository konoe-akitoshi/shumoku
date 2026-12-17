import { langEntries } from '#lib/server/docs.js'
import { layoutContext } from '#lib/server/layout.js'
import { loadYamlReference } from '#lib/server/model.js'
import type { EntryGenerator, PageServerLoad } from './$types'

export const entries: EntryGenerator = langEntries

const labels = {
  en: {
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
  },
  ja: {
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
  },
}

export const load: PageServerLoad = async ({ params: { lang }, url }) => {
  const model = await loadYamlReference()
  return {
    layout: await layoutContext({
      lang,
      title: 'YAML reference',
      description: labels[lang].description,
      pathname: url.pathname,
      sourceUrl: model.source.url,
    }),
    labels: labels[lang],
    model,
  }
}
