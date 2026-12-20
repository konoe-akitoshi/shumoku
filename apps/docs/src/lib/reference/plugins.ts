import type {
  PluginField,
  PluginReference,
  PluginsReferenceModel,
  ServerDocsChannel,
} from '#lib/docs-model.js'
import type { Lang } from '#lib/site.js'
import {
  absoluteUrl,
  type GeneratedPageContent,
  joinBlocks,
  mdTable,
  singleSection,
  versionNoticeText,
} from './format'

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
