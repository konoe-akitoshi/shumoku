import path from 'node:path'
import { scope, type } from 'arktype'
import { readJsonFile } from '#lib/data/files.ts'
import { ServerReferenceModel } from '#lib/domain/reference.ts'
import { repositoryFileUrl } from '#lib/domain/site.ts'
import { parse } from '#lib/shared/schema.ts'

/** The contract the Server serves; `openapi:check` in the Server's typecheck keeps it current. */
export const OPENAPI_FILE = 'apps/server/api/openapi.json'

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const

/** A JSON Schema, read as the short type the reference shows. */
const { typeText: TypeTextSchema } = scope({
  typeText: [
    {
      '$ref?': 'string',
      // OpenAPI 3.1 also allows a list of types, which the reference does not show.
      'type?': 'unknown',
      'items?': 'typeText',
      'oneOf?': 'typeText[]',
      'anyOf?': 'typeText[]',
      'allOf?': 'typeText[]',
    },
    '=>',
    ({ $ref, type: schemaType, items, oneOf = [], anyOf = [], allOf = [] }): string | undefined => {
      if ($ref) return $ref.split('/').at(-1)
      if (schemaType === 'array') return `${items ?? 'unknown'}[]`
      if (typeof schemaType === 'string') return schemaType

      return joinTypes(oneOf, ' | ') ?? joinTypes(anyOf, ' | ') ?? joinTypes(allOf, ' & ')
    },
  ],
}).export()

const ContentSchema = type({ '[string]': { 'schema?': TypeTextSchema } })

const OperationSchema = type({
  'operationId?': 'string',
  'summary?': 'string',
  tags: type('string[]').default(() => []),
  security: type({ '[string]': 'unknown' })
    .array()
    .default(() => []),
  'requestBody?': {
    required: 'boolean = false',
    'content?': ContentSchema,
  },
  responses: {
    '[string]': {
      description: 'string = ""',
      'content?': ContentSchema,
    },
  },
})

const OpenapiDocumentSchema = type({
  info: {
    title: 'string = "Shumoku Server API"',
    version: 'string = "unknown"',
    description: 'string = ""',
  },
  servers: type({ 'url?': 'string' })
    .array()
    .default(() => []),
  paths: {
    '[string]': {
      'get?': OperationSchema,
      'post?': OperationSchema,
      'put?': OperationSchema,
      'patch?': OperationSchema,
      'delete?': OperationSchema,
    },
  },
})

/** Describes every operation with an `operationId` in the Server's OpenAPI contract. */
export async function loadServerApiReference(repoRoot: string): Promise<ServerReferenceModel> {
  const { info, servers, paths } = parse(
    OpenapiDocumentSchema,
    await readJsonFile(path.join(repoRoot, OPENAPI_FILE)),
    OPENAPI_FILE,
  )

  return ServerReferenceModel.fromRaw({
    schemaVersion: 1,
    api: info,
    operations: describeOperations(paths, (servers[0]?.url ?? '').replace(/\/$/, '')),
  })
}

function describeOperations(paths: (typeof OpenapiDocumentSchema.infer)['paths'], prefix: string) {
  return Object.entries(paths)
    .flatMap(([route, item]) =>
      METHODS.flatMap((method) => {
        const operation = item[method]
        if (!operation?.operationId) return []

        return [describeOperation(operation.operationId, method, `${prefix}${route}`, operation)]
      }),
    )
    .sort((left, right) => left.id.localeCompare(right.id))
}

function describeOperation(
  id: string,
  method: string,
  route: string,
  operation: typeof OperationSchema.infer,
) {
  const { requestBody } = operation
  const bodySchema = contentSchema(requestBody?.content)

  return {
    id,
    method: method.toUpperCase(),
    path: route,
    summary: operation.summary ?? id,
    tags: operation.tags,
    authentication: [...new Set(operation.security.flatMap((names) => Object.keys(names)))],
    requestBody:
      requestBody && bodySchema !== undefined
        ? {
            required: requestBody.required,
            contentTypes: Object.keys(requestBody.content ?? {}),
            schema: bodySchema,
          }
        : undefined,
    responses: Object.entries(operation.responses).map(([status, response]) => ({
      status,
      description: response.description,
      schema: contentSchema(response.content),
    })),
    source: {
      file: OPENAPI_FILE,
      url: repositoryFileUrl('main', OPENAPI_FILE),
    },
  }
}

/** The type of the first media type, the only one the reference shows. */
function contentSchema(content: typeof ContentSchema.infer | undefined) {
  const mediaType = Object.values(content ?? {})[0]
  if (!mediaType) return undefined

  return mediaType.schema ?? 'unknown'
}

function joinTypes(types: ReadonlyArray<string | undefined>, separator: string) {
  return types.filter((item) => item !== undefined).join(separator) || undefined
}
