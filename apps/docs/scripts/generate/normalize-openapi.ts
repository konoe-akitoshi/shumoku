import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Result } from '@praha/byethrow'
import * as v from 'valibot'
import { parseModel } from '../../src/lib/domain/model'

type JsonRecord = Record<string, unknown>

const OPENAPI_DOCUMENT_SCHEMA = v.object({
  info: v.object({
    title: v.optional(v.string()),
    version: v.optional(v.string()),
    description: v.optional(v.string()),
  }),
  servers: v.optional(v.array(v.looseObject({ url: v.optional(v.string()) }))),
  paths: v.record(v.string(), v.record(v.string(), v.unknown())),
})

interface ApiResponse {
  status: string
  description: string
  schema?: string
}

interface ApiOperation {
  id: string
  method: string
  path: string
  summary: string
  tags: string[]
  authentication: string[]
  requestBody?: {
    required: boolean
    contentTypes: string[]
    schema: string
  }
  responses: ApiResponse[]
  source: {
    file: string
    url: string
  }
}

interface ServerReferenceModel {
  schemaVersion: 1
  api: {
    title: string
    version: string
    description: string
  }
  operations: ApiOperation[]
}

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const repositoryRoot = path.resolve(scriptDirectory, '../../../..')
const openApiPath = path.join(repositoryRoot, 'apps/server/api/openapi.json')
const outputDirectory = path.join(repositoryRoot, 'apps/docs/references')
const outputPath = path.join(outputDirectory, 'server.json')
const sourceFile = 'apps/server/api/openapi.json'
const sourceUrl = `https://github.com/konoe-akitoshi/shumoku/blob/main/${sourceFile}`

function asRecord(value: unknown, context: string): JsonRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${context} must be an object`)
  }
  return value as JsonRecord
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function readString(record: JsonRecord, key: string): string | undefined {
  const value = record[key]
  return typeof value === 'string' ? value : undefined
}

function renderSchema(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const schema = value as JsonRecord
  const reference = readString(schema, '$ref')
  if (reference) return reference.split('/').at(-1)

  const type = readString(schema, 'type')
  if (type === 'array') return `${renderSchema(schema['items']) ?? 'unknown'}[]`
  if (type === 'object') return 'object'
  if (type) return type

  for (const composition of ['oneOf', 'anyOf', 'allOf']) {
    const members = asArray(schema[composition]).map(renderSchema).filter(Boolean)
    if (members.length > 0) return members.join(composition === 'allOf' ? ' & ' : ' | ')
  }
  return undefined
}

function contentSchema(value: unknown): { contentTypes: string[]; schema: string } | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const content = value as JsonRecord
  const contentTypes = Object.keys(content)
  const firstMediaType = contentTypes[0]
  if (!firstMediaType) return undefined
  const mediaType = asRecord(content[firstMediaType], `${firstMediaType} media type`)
  return {
    contentTypes,
    schema: renderSchema(mediaType['schema']) ?? 'unknown',
  }
}

function normalizeOperation(
  method: string,
  routePath: string,
  operation: JsonRecord,
  serverPrefix: string,
): ApiOperation {
  const id = readString(operation, 'operationId')
  if (!id) throw new Error(`${method.toUpperCase()} ${routePath} has no operationId`)

  const securityNames = asArray(operation['security']).flatMap((requirementValue) => {
    const requirement = asRecord(requirementValue, `${id} security requirement`)
    return Object.keys(requirement)
  })
  const requestBodyValue = operation['requestBody']
  let requestBody: ApiOperation['requestBody']
  if (typeof requestBodyValue === 'object' && requestBodyValue !== null) {
    const body = asRecord(requestBodyValue, `${id} request body`)
    const bodyContent = contentSchema(body['content'])
    if (bodyContent) {
      requestBody = {
        required: body['required'] === true,
        ...bodyContent,
      }
    }
  }

  const responseRecord = asRecord(operation['responses'], `${id} responses`)
  const responses = Object.entries(responseRecord).map(([status, responseValue]): ApiResponse => {
    const response = asRecord(responseValue, `${id} ${status} response`)
    const responseContent = contentSchema(response['content'])
    return {
      status,
      description: readString(response, 'description') ?? '',
      ...(responseContent ? { schema: responseContent.schema } : {}),
    }
  })

  const normalizedPrefix = serverPrefix.endsWith('/') ? serverPrefix.slice(0, -1) : serverPrefix
  return {
    id,
    method: method.toUpperCase(),
    path: `${normalizedPrefix}${routePath}`,
    summary: readString(operation, 'summary') ?? id,
    tags: asArray(operation['tags']).filter((tag): tag is string => typeof tag === 'string'),
    authentication: [...new Set(securityNames)],
    ...(requestBody ? { requestBody } : {}),
    responses,
    source: { file: sourceFile, url: sourceUrl },
  }
}

const parsedDocument = parseModel(
  OPENAPI_DOCUMENT_SCHEMA,
  JSON.parse(await readFile(openApiPath, 'utf8')),
  'OpenAPI document',
)
if (Result.isFailure(parsedDocument)) throw parsedDocument.error
const { info, servers, paths } = parsedDocument.value

const serverPrefix = servers?.[0]?.url ?? ''
const operations: ApiOperation[] = []

for (const [routePath, pathItem] of Object.entries(paths)) {
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    const operationValue = pathItem[method]
    if (typeof operationValue !== 'object' || operationValue === null) continue
    const operation = asRecord(operationValue, `${method.toUpperCase()} ${routePath}`)
    const operationId = readString(operation, 'operationId')
    if (operationId) {
      operations.push(normalizeOperation(method, routePath, operation, serverPrefix))
    }
  }
}

if (operations.length === 0) throw new Error('OpenAPI document contains no operations')
operations.sort((left, right) => left.id.localeCompare(right.id))

const model: ServerReferenceModel = {
  schemaVersion: 1,
  api: {
    title: info.title ?? 'Shumoku Server API',
    version: info.version ?? 'unknown',
    description: info.description ?? '',
  },
  operations,
}

await mkdir(outputDirectory, { recursive: true })
await writeFile(outputPath, `${JSON.stringify(model, null, 2)}\n`)
console.log(
  `[docs] generated ${path.relative(repositoryRoot, outputPath)} (${operations.length} operations)`,
)
