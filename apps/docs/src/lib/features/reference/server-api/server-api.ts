import { versionNoticeText } from '#lib/domain/notices.ts'
import { PageContent } from '#lib/domain/page-content.ts'
import type { ApiOperation, ServerReferenceModel } from '#lib/domain/reference.ts'
import type { ServerDocsChannel } from '#lib/domain/server-docs.ts'
import { type Lang, SiteUrl } from '#lib/domain/site.ts'
import { joinBlocks, mdTable } from '#lib/shared/markdown/blocks.ts'

/** Groups operations by their first tag while keeping first-seen tag order. */
export function groupOperationsByTag<T extends { tags: readonly string[] }>(
  operations: readonly T[],
): Array<[string, T[]]> {
  return [...Map.groupBy(operations, ({ tags }) => tags[0] ?? 'Other')]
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
): PageContent {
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
            `- [\`${operation.method} ${operation.path}\`](${SiteUrl.resolve(SiteUrl.docs(), operationHref(operation.id))}) — ${operation.summary}`,
        )
        .join('\n'),
    ]),
  )
  return PageContent.single({
    url,
    title: labels.title,
    blocks: [notice, eyebrow, labels.description, ...groupBlocks],
    text: [
      notice,
      eyebrow,
      labels.description,
      ...groups.flatMap(([tag, items]) => [
        tag,
        ...items.flatMap((operation) => [operation.method, operation.path, operation.summary]),
      ]),
    ],
  })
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
): PageContent {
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
  return PageContent.single({
    url,
    title: operation.summary,
    blocks: [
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
    ],
    text: [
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
    ],
  })
}
