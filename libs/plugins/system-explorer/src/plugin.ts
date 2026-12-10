// Copyright (C) 2026 system_explorer contributors
// SPDX-License-Identifier: AGPL-3.0-only
//
// System Explorer data source plugin (bundled).
//
// Exposes the public system_explorer samples to Shumoku two ways:
//
//   - `topology` capability (known): `fetchTopology()` returns the authored
//     `SourceNetwork` for the selected sample, so it renders as an ordinary
//     topology layer in the editor.
//   - `scenario` capability (open): the host does not know this contract and
//     skips it (see `missingCapabilityMethods`), but it is declared so the
//     plugin self-documents. Consumers reach the scenario data through the
//     documented methods `listScenarios()` / `getScenario(id)` /
//     `scenarioSchema()`, or generically via `nativeApi(...)`.
//
// The scenario data is the declarative walkthrough (steps / events / packet
// spec) described by `src/scenario/schema.ts`. Packet *bytes* are not built
// here — that stays in the standalone viewer so this plugin has no dependency
// on the renderer/packet-builder.
//
// Data comes from one of two sources (same layout, same validation gate):
//   - bundled snapshot (default): `data/` + `generated-data.ts`, synced from
//     hop-common-manual by `scripts/sync-data.mjs` (pinned SHA).
//   - remote (`dataUrl` config): the flow data published by hop-common-manual
//     at `<dataUrl>/manifest.json` + `<dataUrl>/<sample>/topology.yaml` +
//     `<dataUrl>/<sample>/scenario/<name>.yml` (GitLab Pages `explorer/data/`).
//     Lets a deployed Shumoku server consume the data without a repo checkout.

import {
  type ConnectionResult,
  type DataSourcePlugin,
  readNetworkModel,
  type SourceNetwork,
  type TopologyCapable,
} from '@shumoku/core'
import { scenarios, topologies } from './generated-data.js'
import { parseScenarioDoc } from './scenario/parse.js'
import { SCENARIO_JSON_SCHEMA, type ScenarioDoc, type ScenarioSummary } from './scenario/schema.js'
import type { SystemExplorerPluginConfig } from './types.js'

/** Map a scenario data key (`<sample>-<name>`) to its owning sample id. */
function sampleOfScenarioKey(key: string, topologyIds: string[]): string | undefined {
  return topologyIds
    .filter((id) => key === id || key.startsWith(`${id}-`))
    .sort((a, b) => b.length - a.length)[0]
}

/** A set of flow data regardless of where it came from. */
interface Bundle {
  topologies: Record<string, string>
  /** scenario data key (`<sample>-<name>`) → scenario YAML */
  scenarios: Record<string, string>
  origin: string
}

export class SystemExplorerPlugin implements DataSourcePlugin, TopologyCapable {
  readonly type = 'system-explorer'
  readonly displayName = 'System Explorer'
  readonly capabilities = ['topology', 'scenario'] as const

  private config: SystemExplorerPluginConfig = {}
  private remoteBundle: Promise<Bundle> | null = null

  initialize(config: unknown): void {
    this.config = (config ?? {}) as SystemExplorerPluginConfig
  }

  async testConnection(): Promise<ConnectionResult> {
    const b = await this.bundle()
    return {
      success: true,
      message: `System Explorer: ${Object.keys(b.topologies).length} samples, ${
        Object.keys(b.scenarios).length
      } scenarios (${b.origin})`,
    }
  }

  // ---- TopologyCapable -------------------------------------------------

  async fetchTopology(): Promise<SourceNetwork> {
    const b = await this.bundle()
    const id = this.config.sample ?? Object.keys(b.topologies)[0]
    const yaml = id ? b.topologies[id] : undefined
    if (!id || !yaml) throw new Error(`unknown sample '${String(id)}'`)
    const model = readNetworkModel(yaml)
    return { network: model.config }
  }

  // ---- scenario capability (open; documented for consumers) -----------

  /** All scenarios, keyed by their (globally unique) scenario id. */
  async listScenarios(): Promise<ScenarioSummary[]> {
    const b = await this.bundle()
    return this.docsFrom(b).map((doc) => ({
      id: doc.id,
      topology: doc.topology ?? '',
      name: doc.name,
      title: doc.title,
      group: doc.group,
      layerLabel: doc.layerLabel,
      stepCount: doc.steps.length,
    }))
  }

  /** One scenario doc by its id. */
  async getScenario(id: string): Promise<ScenarioDoc> {
    const b = await this.bundle()
    const doc = this.docsFrom(b).find((d) => d.id === id)
    if (!doc) throw new Error(`unknown scenario '${id}'`)
    return doc
  }

  /** The JSON Schema describing a scenario document. */
  scenarioSchema(): Record<string, unknown> {
    return SCENARIO_JSON_SCHEMA
  }

  /** Sample ids available for the `topology` capability. */
  async listTopologies(): Promise<string[]> {
    const b = await this.bundle()
    return Object.keys(b.topologies)
  }

  // ---- nativeApi escape hatch (generic path for external consumers) ---

  async nativeApi(method: string, params: Record<string, unknown>): Promise<unknown> {
    switch (method) {
      case 'scenario.list':
        return this.listScenarios()
      case 'scenario.get':
        return this.getScenario(String(params['id']))
      case 'scenario.schema':
        return this.scenarioSchema()
      case 'topology.list':
        return this.listTopologies()
      default:
        throw new Error(`unknown nativeApi method '${method}'`)
    }
  }

  // ---- data sourcing ---------------------------------------------------

  /** Resolve the active bundle: remote when `dataUrl` is configured, else the bundled snapshot. */
  private async bundle(): Promise<Bundle> {
    const dataUrl = this.config.dataUrl
    if (dataUrl) return this.loadRemote(dataUrl)
    return { topologies, scenarios, origin: 'bundled snapshot' }
  }

  /** Fetch the published data layout (single-flight; cached for the plugin's lifetime). */
  private loadRemote(dataUrl: string): Promise<Bundle> {
    const base = dataUrl.replace(/\/+$/, '')
    if (!this.remoteBundle) {
      this.remoteBundle = (async () => {
        const manifest = await this.fetchJson<{
          samples: Array<{ id: string; scenarios: Array<{ file: string }> }>
        }>(`${base}/manifest.json`)
        const topologies: Record<string, string> = {}
        const scenarios: Record<string, string> = {}
        for (const s of manifest.samples ?? []) {
          const tid = String(s.id)
          topologies[tid] = await this.fetchText(`${base}/${tid}/topology.yaml`)
          for (const sc of s.scenarios ?? []) {
            const file = String(sc.file)
            // Same key convention as the bundled snapshot (`<sample>-<basename>`),
            // so `sampleOfScenarioKey` resolves the owning topology either way.
            const scBase = file.split('/').pop() ?? file
            const key = `${tid}-${scBase.replace(/\.(ya?ml)$/, '')}`
            scenarios[key] = await this.fetchText(`${base}/${file}`)
          }
        }
        if (Object.keys(topologies).length === 0) {
          throw new Error(`dataUrl ${base}: manifest has no samples`)
        }
        return { topologies, scenarios, origin: `remote ${base}` }
      })()
    }
    return this.remoteBundle
  }

  private async fetchText(url: string): Promise<string> {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`dataUrl fetch failed: HTTP ${res.status} for ${url}`)
    return res.text()
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`dataUrl fetch failed: HTTP ${res.status} for ${url}`)
    return (await res.json()) as T
  }

  private docsFrom(b: Bundle): ScenarioDoc[] {
    const ids = Object.keys(b.topologies)
    return Object.entries(b.scenarios).map(([key, yaml]) =>
      parseScenarioDoc(yaml, sampleOfScenarioKey(key, ids)),
    )
  }
}
