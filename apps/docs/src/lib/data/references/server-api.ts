import path from 'node:path'
import { Result } from '@praha/byethrow'
import * as v from 'valibot'
import { type ModelLoadError, readJsonFile } from '#lib/data/loaders.js'
import {
  ApiOperation,
  ApiRequestBody,
  ApiResponse,
  ServerApiInfo,
  ServerReferenceModel,
  SourceLocation,
} from '#lib/domain/reference.js'
import { parseWithContext } from '#lib/shared/valibot.js'

/** The contract the Server serves; `openapi:check` in the Server's typecheck keeps it current. */
export const OPENAPI_FILE = 'apps/server/api/openapi.json'

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const

/** A JSON Schema, read as the short type the reference shows. */
const TypeTextSchema: v.GenericSchema<unknown, string | undefined> = v.pipe(
  v.object({
    $ref: v.optional(v.string()),
    // OpenAPI 3.1 also allows a list of types, which the reference does not show.
    type: v.optional(v.unknown()),
    items: v.optional(v.lazy(() => TypeTextSchema)),
    oneOf: v.optional(v.array(v.lazy(() => TypeTextSchema)), () => []),
    anyOf: v.optional(v.array(v.lazy(() => TypeTextSchema)), () => []),
    allOf: v.optional(v.array(v.lazy(() => TypeTextSchema)), () => []),
  }),
  v.transform(({ $ref, type, items, oneOf, anyOf, allOf }) => {
    if ($ref) return $ref.split('/').at(-1)
    if (type === 'array') return `${items ?? 'unknown'}[]`
    if (typeof type === 'string') return type

    return joinTypes(oneOf, ' | ') ?? joinTypes(anyOf, ' | ') ?? joinTypes(allOf, ' & ')
  }),
)

const ContentSchema = v.record(v.string(), v.object({ schema: v.optional(TypeTextSchema) }))

const OperationSchema = v.object({
  operationId: v.optional(v.string()),
  summary: v.optional(v.string()),
  tags: v.optional(v.array(v.string()), () => []),
  security: v.optional(v.array(v.record(v.string(), v.unknown())), () => []),
  requestBody: v.optional(
    v.object({
      required: v.optional(v.boolean(), false),
      content: v.optional(ContentSchema),
    }),
  ),
  responses: v.record(
    v.string(),
    v.object({
      description: v.optional(v.string(), ''),
      content: v.optional(ContentSchema),
    }),
  ),
})

const OpenapiDocumentSchema = v.object({
  info: v.object({
    title: v.optional(v.string(), 'Shumoku Server API'),
    version: v.optional(v.string(), 'unknown'),
    description: v.optional(v.string(), ''),
  }),
  servers: v.optional(v.array(v.object({ url: v.optional(v.string()) })), () => []),
  paths: v.record(
    v.string(),
    v.object({
      get: v.optional(OperationSchema),
      post: v.optional(OperationSchema),
      put: v.optional(OperationSchema),
      patch: v.optional(OperationSchema),
      delete: v.optional(OperationSchema),
    }),
  ),
})

/** Describes every operation with an `operationId` in the Server's OpenAPI contract. */
export async function loadServerApiReference(
  repoRoot: string,
): Result.ResultAsync<ServerReferenceModel, ModelLoadError> {
  const raw = await readJsonFile(path.join(repoRoot, OPENAPI_FILE))
  if (Result.isFailure(raw)) return raw

  const document = parseWithContext(OpenapiDocumentSchema, raw.value, OPENAPI_FILE)
  if (Result.isFailure(document)) return document

  const { info, servers, paths } = document.value
  const prefix = (servers[0]?.url ?? '').replace(/\/$/, '')

  return Result.succeed(
    ServerReferenceModel.seal({
      schemaVersion: 1,
      api: ServerApiInfo.seal(info),
      operations: Object.entries(paths)
        .flatMap(([route, item]) =>
          METHODS.flatMap((method) => {
            const operation = item[method]
            if (!operation?.operationId) return []

            return [
              describeOperation(operation.operationId, method, `${prefix}${route}`, operation),
            ]
          }),
        )
        .sort((left, right) => left.id.localeCompare(right.id)),
    }),
  )
}

function describeOperation(
  id: string,
  method: string,
  route: string,
  operation: v.InferOutput<typeof OperationSchema>,
): ApiOperation {
  const { requestBody } = operation
  const bodySchema = contentSchema(requestBody?.content)

  return ApiOperation.seal({
    id,
    method: method.toUpperCase(),
    path: route,
    summary: operation.summary ?? id,
    tags: operation.tags,
    authentication: [...new Set(operation.security.flatMap((names) => Object.keys(names)))],
    requestBody:
      requestBody && bodySchema !== undefined
        ? ApiRequestBody.seal({
            required: requestBody.required,
            contentTypes: Object.keys(requestBody.content ?? {}),
            schema: bodySchema,
          })
        : undefined,
    responses: Object.entries(operation.responses).map(([status, response]) =>
      ApiResponse.seal({
        status,
        description: response.description,
        schema: contentSchema(response.content),
      }),
    ),
    source: SourceLocation.seal({
      file: OPENAPI_FILE,
      url: `https://github.com/konoe-akitoshi/shumoku/blob/main/${OPENAPI_FILE}`,
    }),
  })
}

/** The type of the first media type, the only one the reference shows. */
function contentSchema(content: v.InferOutput<typeof ContentSchema> | undefined) {
  const mediaType = Object.values(content ?? {})[0]
  if (!mediaType) return undefined

  return mediaType.schema ?? 'unknown'
}

function joinTypes(types: ReadonlyArray<string | undefined>, separator: string) {
  return types.filter((type) => type !== undefined).join(separator) || undefined
}
