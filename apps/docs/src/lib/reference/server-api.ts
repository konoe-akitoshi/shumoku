import type { ApiOperation, ServerDocsChannel, ServerReferenceModel } from '#lib/docs-model.js'
import type { Lang } from '#lib/site.js'
import {
  absoluteUrl,
  type GeneratedPageContent,
  joinBlocks,
  mdTable,
  singleSection,
  versionNoticeText,
} from './format'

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
