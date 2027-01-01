import { OpenAPIHono } from '@hono/zod-openapi'
import type { AppServices } from '../app/services.js'
import { createAdminApi } from '../modules/admin/routes.js'
import { createApiTokensApi } from '../modules/api-tokens/routes.js'
import { createAuthApi } from '../modules/auth/routes.js'
import { createCredentialsApi } from '../modules/credentials/routes.js'
import { createDashboardApi } from '../modules/dashboards/routes.js'
import { createDataSourceOperationsApi } from '../modules/data-sources/operations.js'
import { createDataSourceCrudApi } from '../modules/data-sources/routes.js'
import { createDataSourceRuntimeApi } from '../modules/data-sources/runtime.js'
import { createDataSourceScanApi } from '../modules/data-sources/scan.js'
import { createDevicesApi } from '../modules/devices/routes.js'
import { createDiscoveryPolicyApi } from '../modules/discovery-policy/routes.js'
import { createPluginApi } from '../modules/plugins/routes.js'
import { createSettingsApi } from '../modules/settings/routes.js'
import { createShareApi } from '../modules/share/routes.js'
import { createHealthApi, createSystemApi } from '../modules/system/routes.js'
import { createTopologyCrudApi } from '../modules/topologies/routes.js'
import { createTopologyMappingApi } from '../modules/topology-mappings/routes.js'
import { createTopologyObservationApi } from '../modules/topology-observations/routes.js'
import { createTopologyQueryApi } from '../modules/topology-queries/routes.js'
import { createTopologySourceApi } from '../modules/topology-sources/routes.js'
import { createTopologySyncApi } from '../modules/topology-sync/routes.js'
import { createWebhookApi } from '../modules/webhooks/routes.js'
import { createOpenAPIApp, registerSecuritySchemes } from './common.js'

interface OpenApiDocumentOptions {
  version: string
  serverUrl: string
  serverDescription?: string
}

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'])

function operationId(method: string, path: string): string {
  const suffix = path
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      const parameter = /^\{(.+)\}$/.exec(segment)?.[1]
      const words = (parameter ? `by-${parameter}` : segment).split(/[^a-zA-Z0-9]+/).filter(Boolean)
      return words.map((word) => `${word[0]?.toUpperCase() ?? ''}${word.slice(1)}`).join('')
    })
    .join('')
  return `${method.toLowerCase()}${suffix || 'Root'}`
}

function addOperationIds<T>(document: T): T {
  const result = structuredClone(document)
  if (!result || typeof result !== 'object' || !('paths' in result)) return result
  const paths = result.paths
  if (!paths || typeof paths !== 'object') return result

  for (const [path, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!HTTP_METHODS.has(method) || !operation || typeof operation !== 'object') continue
      if (!('operationId' in operation) || typeof operation.operationId !== 'string') {
        Object.assign(operation, { operationId: operationId(method, path) })
      }
    }
  }
  return result
}

/** The routes that answer without a session or token. */
export function createPublicContractApi(services: AppServices) {
  return new OpenAPIHono()
    .route('/auth', createAuthApi(services))
    .route('/health', createHealthApi(services))
    .route('/share', createShareApi(services))
}

/** The routes behind the session or token check. */
export function createProtectedContractApi(services: AppServices) {
  return new OpenAPIHono()
    .route('/datasources', createDataSourceOperationsApi(services))
    .route('/datasources', createDataSourceRuntimeApi(services))
    .route('/datasources', createDataSourceScanApi(services))
    .route('/dashboards', createDashboardApi(services))
    .route('/settings', createSettingsApi(services))
    .route('/plugins', createPluginApi(services))
    .route('/datasources', createDataSourceCrudApi(services))
    .route('/topologies', createTopologyCrudApi(services))
    .route('/topologies', createTopologyObservationApi(services))
    .route('/topologies', createTopologyMappingApi(services))
    .route('/topologies', createTopologyQueryApi(services))
    .route('/topologies', createTopologySourceApi(services))
    .route('/topologies', createTopologySyncApi(services))
    .route('/topologies', createDiscoveryPolicyApi(services))
    .route('/topologies', createDevicesApi(services))
    .route('/credentials', createCredentialsApi(services))
    .route('/webhooks', createWebhookApi(services))
    .route('/system', createSystemApi(services))
    .route('/admin/api-tokens', createApiTokensApi(services))
    .route('/admin', createAdminApi(services))
}

function createContractApi(services: AppServices) {
  const app = createOpenAPIApp()
  registerSecuritySchemes(app)
  return app
    .route('/', createPublicContractApi(services))
    .route('/', createProtectedContractApi(services))
}

/** Every route of the API under `/api`, typed for the Web UI's `hc` client. */
export type AppType = ReturnType<typeof createContractApi>

/** @public */
export function createOpenApiDocument(
  services: AppServices,
  options: OpenApiDocumentOptions,
): ReturnType<OpenAPIHono['getOpenAPI31Document']> {
  const contract = createContractApi(services)
  return addOperationIds(
    contract.getOpenAPI31Document({
      openapi: '3.1.0',
      info: {
        title: 'Shumoku Server API',
        version: options.version,
        description:
          'Authoritative machine-readable contract for Shumoku management, automation, and diagnostics.',
      },
      servers: [
        {
          url: options.serverUrl,
          description: options.serverDescription ?? 'Shumoku Server API',
        },
      ],
    }),
  )
}
