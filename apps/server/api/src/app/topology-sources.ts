import type { SourceNetwork } from '../observation/types.js'
import { readsDevices } from '../plugins/device-read.js'
import { canPullTopology } from '../plugins/types.js'
import type { DataSourceService } from '../services/datasource.js'
import { forgetReadStatus } from '../services/deep-read-service.js'
import type { ObservationsService } from '../services/observations.js'
import { fetchFromSource, resolveSeedsForAutoscan } from '../services/source-fetch.js'
import type { TopologySourcesService } from '../services/topology-sources.js'
import type { TopologyService } from '../services/topology.js'
import type { TopologySourceApplicationService, TopologySourceMutationResult } from './services.js'

function failure(
  status: 400 | 404 | 409 | 500,
  error: string,
): TopologySourceMutationResult<never> {
  return { ok: false, status, error }
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function createTopologySourceApplicationService(dependencies: {
  topologies: TopologyService
  sources: TopologySourcesService
  dataSources: DataSourceService
  observations: ObservationsService
}): TopologySourceApplicationService {
  const { topologies, sources, dataSources, observations } = dependencies
  /** A source that read the devices takes how their reads went with its readings. */
  const forgetReadingsOf = (topologyId: string, dataSourceId: string) => {
    const type = dataSources.get(dataSourceId)?.type
    if (type && readsDevices(type)) forgetReadStatus(topologyId)
  }
  return {
    list(topologyId) {
      if (!topologies.get(topologyId)) return failure(404, 'Topology not found')
      return { ok: true, value: sources.listByTopology(topologyId) }
    },
    async add(topologyId, input) {
      if (!topologies.get(topologyId)) return failure(404, 'Topology not found')
      if ('type' in input && input.type === 'manual') {
        try {
          return {
            ok: true,
            status: 201,
            value: await topologies.attachManualSource(topologyId, input.purpose ?? 'topology'),
          }
        } catch (error) {
          return failure(500, errorMessage(error, 'Failed to attach Manual'))
        }
      }
      if (!('dataSourceId' in input) || !input.dataSourceId || !input.purpose) {
        return failure(400, 'dataSourceId and purpose are required')
      }
      if (!dataSources.get(input.dataSourceId)) return failure(404, 'Data source not found')
      if (sources.find(topologyId, input.dataSourceId, input.purpose)) {
        return failure(409, 'This data source is already linked with this purpose')
      }
      try {
        const source = await sources.add(topologyId, input)
        topologies.clearCacheEntry(topologyId)
        return { ok: true, status: 201, value: source }
      } catch (error) {
        return failure(500, errorMessage(error, 'Failed to add data source'))
      }
    },
    update(topologyId, attachmentId, input) {
      if (!topologies.get(topologyId)) return failure(404, 'Topology not found')
      const existing = sources.get(attachmentId)
      if (!existing || existing.topologyId !== topologyId) {
        return failure(404, 'Topology data source not found')
      }
      const updated = sources.update(attachmentId, input)
      if (!updated) return failure(500, 'Failed to update')
      topologies.clearCacheEntry(topologyId)
      return { ok: true, value: updated }
    },
    remove(topologyId, attachmentId) {
      if (!topologies.get(topologyId)) return failure(404, 'Topology not found')
      const existing = sources.get(attachmentId)
      if (!existing || existing.topologyId !== topologyId) {
        return failure(404, 'Topology data source not found')
      }
      if (!sources.remove(attachmentId)) return failure(500, 'Failed to delete')
      if (existing.purpose === 'topology') {
        observations.deleteForSource(topologyId, existing.dataSourceId)
        forgetReadingsOf(topologyId, existing.dataSourceId)
      }
      topologies.clearCacheEntry(topologyId)
      return { ok: true, value: { success: true } }
    },
    clear(topologyId, sourceId) {
      if (!topologies.get(topologyId)) return failure(404, 'Topology not found')
      const deleted = observations.deleteForSource(topologyId, sourceId)
      forgetReadingsOf(topologyId, sourceId)
      topologies.clearCacheEntry(topologyId)
      return { ok: true, value: { success: true, deleted } }
    },
    async replace(topologyId, replacements) {
      if (!topologies.get(topologyId)) return failure(404, 'Topology not found')
      for (const source of replacements) {
        if (!source.dataSourceId || !source.purpose) {
          return failure(400, 'Each source must have dataSourceId and purpose')
        }
        if (!dataSources.get(source.dataSourceId)) {
          return failure(404, `Data source ${source.dataSourceId} not found`)
        }
      }
      try {
        const result = await sources.replaceAll(topologyId, replacements)
        topologies.clearCacheEntry(topologyId)
        return { ok: true, value: result }
      } catch (error) {
        return failure(500, errorMessage(error, 'Failed to update sources'))
      }
    },
    async sync(topologyId, sourceId) {
      if (!topologies.get(topologyId)) return failure(404, 'Topology not found')
      const attached = sources.find(topologyId, sourceId, 'topology')
      if (!attached) {
        return failure(404, 'Source is not attached to this topology with topology purpose')
      }
      const plugin = await dataSources.getPlugin(sourceId)
      if (!plugin) return failure(404, 'Data source not found')
      let capturedAt = Date.now()
      let observed: SourceNetwork | null = null
      let origin: import('@shumoku/plugin-sdk').Origin | undefined
      let status: 'ok' | 'partial' | 'failed' | 'empty'
      let statusMessage: string | undefined
      let warnings: string[] | undefined
      if (!canPullTopology(plugin)) {
        return failure(
          400,
          `Plugin ${plugin.type} cannot supply topology (no device-read, autoscan or topology capability)`,
        )
      }
      try {
        const fetched = await fetchFromSource(
          topologyId,
          attached,
          plugin,
          { topologyService: topologies, observationsService: observations },
          { seeds: resolveSeedsForAutoscan(topologyId) },
        )
        observed = fetched.source
        origin = fetched.origin
        status = fetched.status
        statusMessage = fetched.statusMessage
        warnings = fetched.warnings
        capturedAt = fetched.capturedAt ?? capturedAt
      } catch (error) {
        status = 'failed'
        statusMessage = error instanceof Error ? error.message : String(error)
      }
      const observation = await observations.record({
        topologyId,
        sourceId,
        capturedAt,
        status,
        ...(statusMessage !== undefined ? { statusMessage } : {}),
        ...(origin !== undefined ? { origin } : {}),
        source: observed,
      })
      observations.updateHysteresis(
        topologyId,
        sourceId,
        observation.status === 'failed' ? 'failed' : 'ok',
        capturedAt,
      )
      if (observation.contributionChanged) {
        topologies.clearCacheEntry(topologyId)
        topologies.precompute(topologyId)
      }
      sources.updateLastSynced(attached.id)
      return {
        ok: true,
        value: {
          observation,
          snapshot: {
            status: observation.status,
            ...(observation.statusMessage !== undefined
              ? { statusMessage: observation.statusMessage }
              : {}),
            capturedAt,
            ...(warnings !== undefined ? { warnings } : {}),
            source: observation.status === 'failed' ? null : observed,
          },
        },
      }
    },
  }
}
