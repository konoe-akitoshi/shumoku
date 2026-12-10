// Copyright (C) 2026 system_explorer contributors
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Configuration for the System Explorer data source.
 *
 * Flow data (topologies + scenarios) comes either from the pinned bundled
 * snapshot (`data/` + `generated-data.ts`, synced from hop-common-manual)
 * or, when `dataUrl` is set, from a live published data layout (e.g. the
 * hop-common-manual GitLab Pages `explorer/data/` URL). `sample` selects
 * which topology `fetchTopology()` returns; `viewerUrl` (optional) is a
 * standalone system_explorer deployment the host can hand to the Embed widget.
 */
export interface SystemExplorerPluginConfig {
  /** Sample id to expose as the topology (default: the first available sample). */
  sample?: string
  /** Base URL of a standalone system_explorer deployment (for embedding). */
  viewerUrl?: string
  /**
   * Published flow data base URL. When set, the plugin fetches
   * `<dataUrl>/manifest.json` + the referenced topology/scenario YAML instead
   * of the bundled snapshot. Example: `https://…/hop-common-manual/explorer/data`.
   */
  dataUrl?: string
}
