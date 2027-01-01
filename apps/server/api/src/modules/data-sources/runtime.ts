import { createRoute } from '@hono/zod-openapi'
import type { AppServices } from '../../app/services.js'
import {
  apiErrorPayload,
  badRequestResponse,
  createOpenAPIApp,
  ErrorSchema,
  protectedRouteSecurity,
  unauthorizedResponse,
} from '../../openapi/common.js'
import {
  AlertCollectionSchema,
  AlertListSchema,
  AlertQuerySchema,
  DataSourceIdParamsSchema,
  DiscoveredMetricListSchema,
  FilterOptionsSchema,
  HostItemListSchema,
  HostListSchema,
  HostParamsSchema,
  InterfaceNeighborListSchema,
  NativeApiRequestSchema,
  NativeApiResultSchema,
} from './schemas.js'

const internalErrorResponse = {
  description: 'The upstream data source request failed',
  content: { 'application/json': { schema: ErrorSchema } },
} as const

const hostsRoute = createRoute({
  method: 'get',
  path: '/{id}/hosts',
  tags: ['Data Sources'],
  summary: 'List hosts from a data source',
  security: protectedRouteSecurity,
  request: { params: DataSourceIdParamsSchema },
  responses: {
    200: {
      description: 'Hosts exposed by the plugin',
      content: { 'application/json': { schema: HostListSchema } },
    },
    401: unauthorizedResponse,
    500: internalErrorResponse,
  },
})

const hostItemsRoute = createRoute({
  method: 'get',
  path: '/{id}/hosts/{hostId}/items',
  tags: ['Data Sources'],
  summary: 'List metric items for a host',
  security: protectedRouteSecurity,
  request: { params: HostParamsSchema },
  responses: {
    200: {
      description: 'Host metric items',
      content: { 'application/json': { schema: HostItemListSchema } },
    },
    401: unauthorizedResponse,
    500: internalErrorResponse,
  },
})

const neighborsRoute = createRoute({
  method: 'get',
  path: '/{id}/hosts/{hostId}/neighbors',
  tags: ['Data Sources'],
  summary: 'List interface neighbors for a host',
  security: protectedRouteSecurity,
  request: { params: HostParamsSchema },
  responses: {
    200: {
      description: 'LLDP or CDP interface neighbors',
      content: { 'application/json': { schema: InterfaceNeighborListSchema } },
    },
    401: unauthorizedResponse,
    500: internalErrorResponse,
  },
})

const metricsRoute = createRoute({
  method: 'get',
  path: '/{id}/hosts/{hostId}/metrics',
  tags: ['Data Sources'],
  summary: 'Discover metrics for a host',
  security: protectedRouteSecurity,
  request: { params: HostParamsSchema },
  responses: {
    200: {
      description: 'Metrics currently exposed for the host',
      content: { 'application/json': { schema: DiscoveredMetricListSchema } },
    },
    401: unauthorizedResponse,
    500: internalErrorResponse,
  },
})

const filterOptionsRoute = createRoute({
  method: 'get',
  path: '/{id}/filter-options',
  tags: ['Data Sources'],
  summary: 'Get legacy topology filter options',
  description:
    'Compatibility endpoint for NetBox site and tag selectors. Prefer config-options for new plugins.',
  security: protectedRouteSecurity,
  request: { params: DataSourceIdParamsSchema },
  responses: {
    200: {
      description: 'Available sites and tags',
      content: { 'application/json': { schema: FilterOptionsSchema } },
    },
    400: badRequestResponse,
    401: unauthorizedResponse,
    500: internalErrorResponse,
  },
})

const alertsRoute = createRoute({
  method: 'get',
  path: '/{id}/alerts',
  tags: ['Data Sources'],
  summary: 'Get alerts from a data source',
  security: protectedRouteSecurity,
  request: { params: DataSourceIdParamsSchema, query: AlertQuerySchema },
  responses: {
    200: {
      description: 'Alerts returned by the plugin',
      content: { 'application/json': { schema: AlertListSchema } },
    },
    400: badRequestResponse,
    401: unauthorizedResponse,
    500: internalErrorResponse,
  },
})

const notCollectedResponse = {
  description: 'The data source does not report alerts',
  content: { 'application/json': { schema: ErrorSchema } },
}

const alertCollectionRoute = createRoute({
  method: 'get',
  path: '/{id}/alerts/collection',
  tags: ['Data Sources'],
  summary: "How the Server's collection of a data source's alerts goes",
  security: protectedRouteSecurity,
  request: { params: DataSourceIdParamsSchema },
  responses: {
    200: {
      description: 'Collection state',
      content: { 'application/json': { schema: AlertCollectionSchema } },
    },
    401: unauthorizedResponse,
    404: notCollectedResponse,
  },
})

const alertRefreshRoute = createRoute({
  method: 'post',
  path: '/{id}/alerts/refresh',
  tags: ['Data Sources'],
  summary: "Collect a data source's alerts now",
  security: protectedRouteSecurity,
  request: { params: DataSourceIdParamsSchema },
  responses: {
    200: {
      description: 'Collection state after the poll',
      content: { 'application/json': { schema: AlertCollectionSchema } },
    },
    401: unauthorizedResponse,
    404: notCollectedResponse,
  },
})

const nativeRoute = createRoute({
  method: 'post',
  path: '/{id}/_native',
  tags: ['Development'],
  summary: 'Call a plugin native API method',
  description: 'Development-only escape hatch for loopback API automation.',
  security: protectedRouteSecurity,
  request: {
    params: DataSourceIdParamsSchema,
    body: { required: true, content: { 'application/json': { schema: NativeApiRequestSchema } } },
  },
  responses: {
    200: {
      description: 'Raw upstream result',
      content: { 'application/json': { schema: NativeApiResultSchema } },
    },
    400: badRequestResponse,
    401: unauthorizedResponse,
    404: {
      description: 'Unavailable outside development or data source not found',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    500: internalErrorResponse,
  },
})

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createDataSourceRuntimeApi(services: {
  dataSources: Pick<AppServices['dataSources'], 'operations'>
}) {
  const app = createOpenAPIApp()
  const service = services.dataSources.operations

  return app
    .openapi(hostsRoute, async (c) => {
      try {
        return c.json(await service.getHosts(c.req.valid('param').id), 200)
      } catch (error) {
        return c.json(apiErrorPayload(c, errorMessage(error), 500), 500)
      }
    })
    .openapi(hostItemsRoute, async (c) => {
      try {
        const { id, hostId } = c.req.valid('param')
        return c.json(await service.getHostItems(id, hostId), 200)
      } catch (error) {
        return c.json(apiErrorPayload(c, errorMessage(error), 500), 500)
      }
    })
    .openapi(neighborsRoute, async (c) => {
      try {
        const { id, hostId } = c.req.valid('param')
        return c.json(await service.getInterfaceNeighbors(id, hostId), 200)
      } catch (error) {
        return c.json(apiErrorPayload(c, errorMessage(error), 500), 500)
      }
    })
    .openapi(metricsRoute, async (c) => {
      try {
        const { id, hostId } = c.req.valid('param')
        return c.json(await service.discoverMetrics(id, hostId), 200)
      } catch (error) {
        return c.json(apiErrorPayload(c, errorMessage(error), 500), 500)
      }
    })
    .openapi(filterOptionsRoute, async (c) => {
      try {
        const options = await service.getFilterOptions(c.req.valid('param').id)
        if (!options) {
          return c.json(
            apiErrorPayload(c, 'Filter options not supported for this data source type', 400),
            400,
          )
        }
        return c.json(options, 200)
      } catch (error) {
        return c.json(apiErrorPayload(c, errorMessage(error), 500), 500)
      }
    })
    .openapi(alertsRoute, async (c) => {
      try {
        const query = c.req.valid('query')
        const alerts = await service.getAlerts(c.req.valid('param').id, {
          ...(query.timeRange !== undefined ? { timeRange: query.timeRange } : {}),
          ...(query.activeOnly !== undefined ? { activeOnly: query.activeOnly } : {}),
          ...(query.minSeverity !== undefined ? { minSeverity: query.minSeverity } : {}),
        })
        if (!alerts)
          return c.json(apiErrorPayload(c, 'Data source does not support alerts', 400), 400)
        return c.json(alerts, 200)
      } catch (error) {
        return c.json(apiErrorPayload(c, errorMessage(error), 500), 500)
      }
    })
    .openapi(alertCollectionRoute, (c) => {
      const collection = service.getAlertCollection(c.req.valid('param').id)
      if (!collection)
        return c.json(apiErrorPayload(c, 'Data source does not report alerts', 404), 404)
      return c.json(collection, 200)
    })
    .openapi(alertRefreshRoute, async (c) => {
      const collection = await service.refreshAlerts(c.req.valid('param').id)
      if (!collection)
        return c.json(apiErrorPayload(c, 'Data source does not report alerts', 404), 404)
      return c.json(collection, 200)
    })
    .openapi(nativeRoute, async (c) => {
      if (process.env['NODE_ENV'] !== 'development') {
        return c.json(apiErrorPayload(c, 'Not found', 404), 404)
      }
      try {
        const { method, params } = c.req.valid('json')
        const result = await service.callNative(c.req.valid('param').id, method, params)
        if (!result.ok)
          return c.json(apiErrorPayload(c, result.error, result.status), result.status)
        return c.json({ result: result.result }, 200)
      } catch (error) {
        return c.json(apiErrorPayload(c, errorMessage(error), 500), 500)
      }
    })
}
