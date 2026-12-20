import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'
import type { Context } from 'hono'
import type { ZodType } from 'zod'
import type {
  AppServices,
  TopologyImmediateResult,
  TopologyReadResult,
} from '../../app/services.js'
import {
  apiErrorPayload,
  createOpenAPIApp,
  ErrorSchema,
  protectedRouteSecurity,
} from '../../openapi/common.js'
import {
  DerivingSchema,
  ParsedTopologySchema,
  TopologyCompositionSchema,
  TopologyContextSchema,
  TopologyExportQuerySchema,
  TopologyIdParamsSchema,
  TopologyRenderSchema,
  TopologyViewSchema,
  UpdateTopologyCompositionSchema,
} from './schemas.js'

const errorResponse = {
  description: 'Topology operation failed',
  content: { 'application/json': { schema: ErrorSchema } },
} as const
const pendingResponse = {
  description: 'The initial topology derivation is still running',
  content: { 'application/json': { schema: DerivingSchema } },
} as const
const commonResponses = {
  202: pendingResponse,
  400: errorResponse,
  404: errorResponse,
  422: errorResponse,
  500: errorResponse,
} as const

function readRoute<P extends string>(path: P, summary: string, schema: ZodType) {
  return createRoute({
    method: 'get',
    path,
    tags: ['Topologies'],
    summary,
    security: protectedRouteSecurity,
    request: { params: TopologyIdParamsSchema },
    responses: {
      200: { description: summary, content: { 'application/json': { schema } } },
      202: commonResponses[202],
      400: commonResponses[400],
      404: commonResponses[404],
      422: commonResponses[422],
      500: commonResponses[500],
    },
  })
}

const parsedRoute = readRoute(
  '/{id}/parsed',
  'Get parsed topology and node positions',
  ParsedTopologySchema,
)
const viewRoute = readRoute(
  '/{id}/view',
  'Get graph and the server-baked drawing',
  TopologyViewSchema,
)
const renderRoute = readRoute(
  '/{id}/render',
  'Render a topology for embedding',
  TopologyRenderSchema,
)
const ExportBodySchema = z.string().openapi({ type: 'string', format: 'binary' })
const exportRoute = createRoute({
  method: 'get',
  path: '/{id}/export',
  tags: ['Topologies'],
  summary: 'Download a rendered topology',
  security: protectedRouteSecurity,
  request: { params: TopologyIdParamsSchema, query: TopologyExportQuerySchema },
  responses: {
    200: {
      description: 'Rendered topology file',
      content: {
        'image/svg+xml': { schema: ExportBodySchema },
        'image/png': { schema: ExportBodySchema },
        'text/html': { schema: ExportBodySchema },
      },
      headers: {
        'Content-Disposition': {
          description: 'Attachment filename',
          schema: { type: 'string' as const },
        },
      },
    },
    202: commonResponses[202],
    400: commonResponses[400],
    404: commonResponses[404],
    422: commonResponses[422],
    500: commonResponses[500],
  },
})
const contextRoute = readRoute(
  '/{id}/context',
  'Get simplified topology context',
  TopologyContextSchema,
)
const compositionRoute = createRoute({
  method: 'get',
  path: '/{id}/composition',
  tags: ['Topologies'],
  summary: 'Get topology composition policy',
  security: protectedRouteSecurity,
  request: { params: TopologyIdParamsSchema },
  responses: {
    200: {
      description: 'Topology composition policy',
      content: { 'application/json': { schema: TopologyCompositionSchema } },
    },
    400: commonResponses[400],
    404: commonResponses[404],
  },
})
const updateCompositionRoute = createRoute({
  method: 'put',
  path: '/{id}/composition',
  tags: ['Topologies'],
  summary: 'Update topology composition policy',
  security: protectedRouteSecurity,
  request: {
    params: TopologyIdParamsSchema,
    body: {
      required: true,
      content: { 'application/json': { schema: UpdateTopologyCompositionSchema } },
    },
  },
  responses: {
    200: {
      description: 'Updated composition policy',
      content: { 'application/json': { schema: TopologyCompositionSchema } },
    },
    400: commonResponses[400],
    404: commonResponses[404],
    422: commonResponses[422],
    500: commonResponses[500],
  },
})

function respond<T>(c: Context, result: TopologyReadResult<T>) {
  if (result.kind === 'ready') return c.json(result.value, 200)
  return respondPendingOrError(c, result)
}

function respondPendingOrError(
  c: Context,
  result: Exclude<TopologyReadResult<unknown>, { kind: 'ready' }>,
) {
  if (result.kind === 'deriving') return c.json({ deriving: true as const }, 202)
  const payload = apiErrorPayload(c, result.error, result.status)
  const body = result.errorPhase ? { ...payload, errorPhase: result.errorPhase } : payload
  return c.json(body, result.status)
}

function respondImmediate<T>(
  c: Parameters<Parameters<OpenAPIHono['openapi']>[1]>[0],
  result: TopologyImmediateResult<T>,
) {
  return result.kind === 'ready'
    ? c.json(result.value, 200)
    : c.json(apiErrorPayload(c, result.error, result.status), result.status)
}

function encodedFilename(filename: string): string {
  return encodeURIComponent(filename).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

function contentDisposition(filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodedFilename(filename)}`
}

export function createTopologyQueryApi(services: Pick<AppServices, 'topologyQueries'>) {
  const app = createOpenAPIApp()
  const service = services.topologyQueries
  return app
    .openapi(parsedRoute, async (c) => respond(c, await service.parsed(c.req.valid('param').id)))
    .openapi(viewRoute, async (c) => {
      const result = await service.serializedView(c.req.valid('param').id)
      if (result.kind === 'ready') return c.json(JSON.parse(result.value), 200)
      return respondPendingOrError(c, result)
    })
    .openapi(renderRoute, async (c) => respond(c, await service.render(c.req.valid('param').id)))
    .openapi(exportRoute, async (c) => {
      const result = await service.export(c.req.valid('param').id, c.req.valid('query'))
      if (result.kind !== 'ready') return respondPendingOrError(c, result)
      const body =
        typeof result.value.body === 'string'
          ? result.value.body
          : Uint8Array.from(result.value.body).buffer
      return new Response(body, {
        headers: {
          'Content-Type': result.value.contentType,
          'Content-Disposition': contentDisposition(result.value.filename),
          'Cache-Control': 'private, no-store',
        },
      })
    })
    .openapi(contextRoute, async (c) => respond(c, await service.context(c.req.valid('param').id)))
    .openapi(compositionRoute, (c) =>
      respondImmediate(c, service.getComposition(c.req.valid('param').id)),
    )
    .openapi(updateCompositionRoute, (c) => {
      const body = c.req.valid('json')
      const normalizeCriteria = (
        items: Array<{
          attr: 'metadata' | 'name' | 'subnet'
          value: string
          key?: string | undefined
        }>,
      ) =>
        items.map((item) => ({
          attr: item.attr,
          value: item.value,
          ...(item.key !== undefined ? { key: item.key } : {}),
        }))
      const scope =
        body.scope !== undefined
          ? {
              ...(body.scope.include !== undefined
                ? { include: normalizeCriteria(body.scope.include) }
                : {}),
              ...(body.scope.exclude !== undefined
                ? { exclude: normalizeCriteria(body.scope.exclude) }
                : {}),
            }
          : undefined
      return respondImmediate(
        c,
        service.updateComposition(c.req.valid('param').id, {
          scopeMode: body.scopeMode,
          scopeSourceId: body.scopeSourceId,
          scope,
          compositionMode: body.compositionMode,
        }),
      )
    })
}
