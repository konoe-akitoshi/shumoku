/**
 * Plugins Module
 *
 * Data source plugin system for Shumoku.
 */

export { AristaCvCuePlugin } from 'shumoku-plugin-arista-cv-cue'
export { ArubaInstantOnPlugin } from 'shumoku-plugin-aruba-instant-on'
export { GrafanaPlugin } from 'shumoku-plugin-grafana'
export { HuaweiNceCampusPlugin } from 'shumoku-plugin-huawei-nce-campus'
// Re-export plugin classes from bundled plugins
export { NetBoxPlugin } from 'shumoku-plugin-netbox'
export { NetworkScanPlugin } from 'shumoku-plugin-network-scan'
export { PrometheusPlugin } from 'shumoku-plugin-prometheus'
export { SystemExplorerPlugin } from 'shumoku-plugin-system-explorer'
export { ZabbixPlugin } from 'shumoku-plugin-zabbix'
export {
  addPlugin,
  getAllPlugins,
  getConfigPath,
  getLoadedPlugins,
  getPluginManifest,
  getPluginsDir,
  installPluginFromUrl,
  installPluginFromZip,
  isBundledPlugin,
  isExternalPlugin,
  loadPluginsFromConfig,
  markBundledPlugins,
  reloadPlugins,
  removePlugin,
  setPluginEnabled,
} from './loader.js'

import { markBundledPlugins } from './loader.js'

export * from './registry.js'
export * from './types.js'

import { register as registerAristaCvCue } from 'shumoku-plugin-arista-cv-cue'
import { register as registerArubaInstantOn } from 'shumoku-plugin-aruba-instant-on'
import { register as registerGrafana } from 'shumoku-plugin-grafana'
import { register as registerHuaweiNceCampus } from 'shumoku-plugin-huawei-nce-campus'
import { register as registerNetBox } from 'shumoku-plugin-netbox'
import { register as registerNetworkScan } from 'shumoku-plugin-network-scan'
import { register as registerNewRelic } from 'shumoku-plugin-newrelic'
import { register as registerPrometheus } from 'shumoku-plugin-prometheus'
import { register as registerSystemExplorer } from 'shumoku-plugin-system-explorer'
import { register as registerZabbix } from 'shumoku-plugin-zabbix'
import { registerManualPlugin } from './manual-plugin.js'
// Register bundled plugins
import { pluginRegistry } from './registry.js'
import { registerSnmpPlugin } from './snmp-plugin.js'

export function registerBundledPlugins(): void {
  registerManualPlugin(pluginRegistry)
  registerSnmpPlugin(pluginRegistry)
  registerNetBox(pluginRegistry)
  registerZabbix(pluginRegistry)
  registerPrometheus(pluginRegistry)
  registerSystemExplorer(pluginRegistry)
  registerGrafana(pluginRegistry)
  registerArubaInstantOn(pluginRegistry)
  registerAristaCvCue(pluginRegistry)
  registerHuaweiNceCampus(pluginRegistry)
  registerNetworkScan(pluginRegistry)
  registerNewRelic(pluginRegistry)
  markBundledPlugins()

  console.log('[Plugins] Bundled plugins registered')
}
