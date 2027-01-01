<script lang="ts">
  import {
    ArrowLeftIcon,
    ArrowSquareOutIcon,
    CaretDownIcon,
    CaretRightIcon,
    ChartLineIcon,
    CheckCircleIcon,
    CubeIcon,
    GearSixIcon,
    LinkBreakIcon,
    LinkIcon,
    MagnifyingGlassIcon,
    WarningIcon,
  } from 'phosphor-svelte'
  import { api } from '#lib/api.js'
  import { Button } from '#lib/components/ui/button/index.js'
  import * as Dialog from '#lib/components/ui/dialog/index.js'
  import { resolveNodeMetricsTarget } from '#lib/metrics-discovery.js'
  import {
    type EdgeMetrics,
    liveSourceOf,
    mappingHosts,
    mappingStore,
    metricsSources,
    preferences,
    sourceMappings,
    watchTopologyLive,
  } from '#lib/stores/index.js'
  import type { DiscoveredMetric, MetricsMapping } from '#lib/types.js'
  import { formatTraffic } from '#lib/utils/format.js'
  import type { NodeSelectEvent } from './topology/TopologyView.svelte'

  interface Props {
    open: boolean
    topologyId: string
    netboxBaseUrl: string | undefined
    nodeData: NodeSelectEvent | null
    currentMapping: MetricsMapping | null
    onSaved?: (nodeId: string, mapping: { hostId?: string; hostName?: string }) => void
  }

  let {
    open = $bindable(false),
    topologyId,
    netboxBaseUrl,
    nodeData = null,
    currentMapping = null,
    onSaved,
  }: Props = $props()

  // View mode: 'status' shows current state, 'mapping' shows configuration
  let mode = $state<'status' | 'mapping'>('status')

  // State for mapping mode
  let selectedHostId = $state('')
  let saving = $state(false)
  let searchQuery = $state('')

  // Use hosts from shared store
  let hosts = $derived($mappingHosts)
  let loadingHosts = $derived($mappingStore.hostsLoading)

  // State for metrics discovery
  let discoveredMetrics = $state<DiscoveredMetric[]>([])
  let metricsLoadStatus = $state<'idle' | 'loading' | 'loaded' | 'error'>('idle')
  let metricsLoadKey = $state('')
  let metricsError = $state('')
  let metricsExpanded = $state(false)
  let metricsSearchQuery = $state('')

  // Computed
  let filteredHosts = $derived(
    searchQuery
      ? hosts.filter(
          (h) =>
            h.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            h.displayName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            h.ip?.includes(searchQuery),
        )
      : hosts,
  )

  // Group filtered hosts by source so the radio list can render a
  // header per data source when 2+ are attached. With a single source
  // the header is suppressed to keep the simpler look.
  let groupedFilteredHosts = $derived.by(() => {
    const groups = new Map<string, { sourceName: string; items: typeof filteredHosts }>()
    for (const h of filteredHosts) {
      const g = groups.get(h.sourceId)
      if (g) g.items.push(h)
      else groups.set(h.sourceId, { sourceName: h.sourceName, items: [h] })
    }
    return [...groups.values()]
  })

  let currentNodeMapping = $derived(nodeData && currentMapping?.nodes?.[nodeData.node.id])
  let hasMetricsSource = $derived($metricsSources.length > 0)
  // Resolve provenance from the authoritative source-qualified mappings. Host
  // inventories are live plugin data loaded only by the Mapping picker; metric
  // discovery must not depend on that unrelated lazy request (#651).
  let metricsTarget = $derived(
    resolveNodeMetricsTarget($sourceMappings, nodeData?.node.id, currentNodeMapping?.hostId),
  )
  let metricsTargetKey = $derived(
    `${nodeData?.node.id ?? ''}\t${currentNodeMapping?.hostId ?? ''}\t${metricsTarget?.sourceId ?? ''}`,
  )

  // Filter discovered metrics by search query
  let filteredMetrics = $derived(
    metricsSearchQuery
      ? discoveredMetrics.filter(
          (m) =>
            m.name.toLowerCase().includes(metricsSearchQuery.toLowerCase()) ||
            m.help?.toLowerCase().includes(metricsSearchQuery.toLowerCase()) ||
            Object.entries(m.labels).some(
              ([k, v]) =>
                k.toLowerCase().includes(metricsSearchQuery.toLowerCase()) ||
                v.toLowerCase().includes(metricsSearchQuery.toLowerCase()),
            ),
        )
      : discoveredMetrics,
  )

  // NetBox device URL (search by name since we don't have device ID)
  let netboxDeviceUrl = $derived(
    netboxBaseUrl && nodeData?.node.id
      ? `${netboxBaseUrl}/dcim/devices/?name=${encodeURIComponent(nodeData.node.id)}`
      : undefined,
  )

  // Get current metrics for this node.
  // NOTE: this reads the RAW live metrics only (not the diagram's composed
  // membership+value view). So a node that IS mapped but hasn't received its
  // first poll shows Device "Unknown" / Monitoring "—" until a value lands —
  // the same membership-vs-values conflation the weathermap overlay was
  // refactored to separate (see TopologyView's nodeStatusView). If we
  // want the modal to distinguish "mapped, awaiting first value" from a genuine
  // 'unknown' verdict, compose $nodeMapping here the same way and show a
  // distinct "waiting for data" state instead of "Unknown".
  // The live values of this topology: the same feed its drawing shows, while the panel is open.
  const live = watchTopologyLive(() =>
    open && preferences.liveUpdates && topologyId ? liveSourceOf(topologyId) : null,
  )
  let nodeMetrics = $derived(nodeData ? live.metrics?.nodes?.[nodeData.node.id] : null)
  let mappedMetricsSourceCount = $derived(
    nodeMetrics?.observations?.length ?? (currentNodeMapping?.hostId ? 1 : 0),
  )

  // Get metrics for connected links - read live.metrics outside the reduce so it stays reactive
  let linkMetricsMap = $derived.by(() => {
    const allLinkMetrics = live.metrics?.links
    if (!nodeData?.connectedLinks || !allLinkMetrics) return {}

    return nodeData.connectedLinks.reduce(
      (acc, link) => {
        const metrics = allLinkMetrics[link.id]
        if (metrics) {
          acc[link.id] = metrics
        }
        return acc
      },
      {} as Record<string, EdgeMetrics>,
    )
  })

  // Reset state when modal opens
  $effect(() => {
    if (open) {
      mode = 'status'
      metricsExpanded = false
      discoveredMetrics = []
      metricsLoadStatus = 'idle'
      metricsLoadKey = ''
      metricsError = ''
      metricsSearchQuery = ''
    }
  })

  // A node, binding, or owning source change invalidates the previous result.
  // Keep an explicit request state so a successful empty response stays loaded
  // instead of retriggering forever.
  $effect(() => {
    const key = metricsTargetKey
    if (metricsLoadKey === key) return
    metricsLoadKey = key
    metricsLoadStatus = 'idle'
    discoveredMetrics = []
    metricsError = ''
  })

  // Expanding before the mapping view resolves is safe: once source-qualified
  // provenance arrives, this effect starts exactly one request for that target.
  $effect(() => {
    if (metricsExpanded && metricsTarget && metricsLoadStatus === 'idle') {
      void loadDiscoveredMetrics()
    }
  })

  // Hosts are loaded via shared store, no need to load separately

  // Set initial selected host when entering mapping mode
  $effect(() => {
    if (mode === 'mapping' && nodeData && currentMapping) {
      const mapping = currentMapping.nodes?.[nodeData.node.id]
      selectedHostId = mapping?.hostId || ''
    }
  })

  // Hosts are loaded via shared store

  async function loadDiscoveredMetrics() {
    const target = metricsTarget
    const requestKey = metricsTargetKey
    if (!target) return

    metricsLoadStatus = 'loading'
    metricsError = ''
    try {
      const metrics = await api.dataSources.discoverMetrics(target.sourceId, target.hostId)
      if (metricsTargetKey !== requestKey) return
      discoveredMetrics = metrics
      metricsLoadStatus = 'loaded'
    } catch (e) {
      if (metricsTargetKey !== requestKey) return
      metricsError = e instanceof Error ? e.message : 'Failed to load metrics'
      metricsLoadStatus = 'error'
    }
  }

  function handleMetricsToggle() {
    metricsExpanded = !metricsExpanded
  }

  function formatMetricValue(value: number | string | boolean): string {
    if (typeof value === 'boolean') return value ? 'true' : 'false'
    if (typeof value === 'string') return value
    if (value === 0) return '0'
    if (Math.abs(value) >= 1e12) return `${(value / 1e12).toFixed(2)}T`
    if (Math.abs(value) >= 1e9) return `${(value / 1e9).toFixed(2)}G`
    if (Math.abs(value) >= 1e6) return `${(value / 1e6).toFixed(2)}M`
    if (Math.abs(value) >= 1e3) return `${(value / 1e3).toFixed(2)}K`
    if (Number.isInteger(value)) return value.toString()
    return value.toFixed(2)
  }

  async function handleSave() {
    if (!nodeData) return

    saving = true
    try {
      const selectedHost = hosts.find((h) => h.id === selectedHostId)
      const mapping = selectedHostId
        ? {
            hostId: selectedHostId,
            ...(selectedHost?.name !== undefined ? { hostName: selectedHost.name } : {}),
          }
        : {}

      // Update via shared store (which handles API call)
      await mappingStore.updateNode(nodeData.node.id, mapping)

      if (onSaved) {
        onSaved(nodeData.node.id, mapping)
      }
      mode = 'status' // Return to status view after saving
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to save mapping')
    } finally {
      saving = false
    }
  }

  function handleClear() {
    selectedHostId = ''
  }

  function handleClose() {
    open = false
    searchQuery = ''
    mode = 'status'
  }

  function formatUtilization(value: number | undefined): string {
    if (value === undefined) return '-'
    return `${value.toFixed(1)}%`
  }

  function getStatusColor(status: string | undefined): string {
    switch (status) {
      case 'up':
        return 'text-success'
      case 'down':
        return 'text-destructive'
      case 'warning':
      case 'degraded':
        return 'text-warning'
      default:
        return 'text-muted-foreground'
    }
  }

  function getStatusBgColor(status: string | undefined): string {
    switch (status) {
      case 'up':
        return 'bg-success'
      case 'down':
        return 'bg-destructive'
      case 'warning':
      case 'degraded':
        return 'bg-warning'
      default:
        return 'bg-muted-foreground'
    }
  }

  function getDeviceLabel(status: string | undefined): string {
    switch (status) {
      case 'up':
        return 'Up'
      case 'down':
        return 'Down'
      case 'warning':
        return 'Warning'
      case 'degraded':
        return 'Degraded'
      default:
        return 'Unknown'
    }
  }

  // ----- Monitoring health (orthogonal to device status) ------------------

  function getMonitoringBgColor(monitoring: string | undefined): string {
    switch (monitoring) {
      case 'healthy':
        return 'bg-success'
      case 'failing':
        return 'bg-destructive'
      case 'degraded':
        return 'bg-warning'
      case 'paused':
        return 'bg-info'
      case 'pending':
        return 'bg-muted-foreground'
      default:
        return 'bg-muted-foreground'
    }
  }

  function getMonitoringTextColor(monitoring: string | undefined): string {
    switch (monitoring) {
      case 'healthy':
        return 'text-success'
      case 'failing':
        return 'text-destructive'
      case 'degraded':
        return 'text-warning'
      case 'paused':
        return 'text-info'
      default:
        return 'text-muted-foreground'
    }
  }

  function getMonitoringLabel(monitoring: string | undefined): string {
    switch (monitoring) {
      case 'healthy':
        return 'Healthy'
      case 'failing':
        return 'Failing'
      case 'degraded':
        return 'Degraded'
      case 'pending':
        return 'Pending'
      case 'paused':
        return 'Paused'
      default:
        return '—'
    }
  }

  function stripHtmlTags(text: string | undefined): string {
    if (!text) return ''
    return text.replace(/<[^>]*>/g, '')
  }
</script>

<Dialog.Root
  {open}
  onOpenChange={(isOpen) => {
    if (!isOpen) handleClose()
  }}
>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title class="flex items-center gap-2">
        {#if mode === 'mapping'}
          <button
            class="p-1 -ml-1 rounded hover:bg-muted transition-colors"
            onclick={() => (mode = 'status')}
            aria-label="Back to status"
          >
            <ArrowLeftIcon size={16} />
          </button>
        {/if}
        {stripHtmlTags(nodeData?.node.label) || 'Node'}
      </Dialog.Title>
    </Dialog.Header>

    {#if nodeData}
      {#if mode === 'status'}
        <!-- STATUS VIEW -->
        <Dialog.Body>
          <div class="space-y-4">
            <!-- Node Info & Status -->
            <div class="bg-muted/50 rounded-lg p-4 space-y-3">
              <!-- Mapping row -->
              <div class="flex items-center justify-between">
                <span class="text-xs uppercase tracking-wide text-muted-foreground">Mapping</span>
                {#if mappedMetricsSourceCount > 0}
                  <span class="text-xs text-foreground">
                    {mappedMetricsSourceCount}
                    {mappedMetricsSourceCount === 1 ? 'source' : 'sources'}
                  </span>
                {:else}
                  <span class="inline-flex items-center gap-1 text-xs text-warning">
                    <LinkBreakIcon size={12} />
                    Not mapped
                  </span>
                {/if}
              </div>

              <!-- Device status row -->
              <div class="flex items-center justify-between">
                <span class="text-xs uppercase tracking-wide text-muted-foreground">Device</span>
                <div class="flex items-center gap-2">
                  <span class="w-2.5 h-2.5 rounded-full {getStatusBgColor(nodeMetrics?.status)}"
                  ></span>
                  <span class="text-sm font-medium {getStatusColor(nodeMetrics?.status)}">
                    {getDeviceLabel(nodeMetrics?.status)}
                  </span>
                </div>
              </div>

              <!-- Monitoring health row (orthogonal to device) -->
              {#if mappedMetricsSourceCount > 0}
                <div class="flex items-center justify-between">
                  <span class="text-xs uppercase tracking-wide text-muted-foreground">
                    Monitoring
                  </span>
                  <div class="flex flex-col items-end gap-0.5">
                    <div class="flex items-center gap-2">
                      <span
                        class="w-2.5 h-2.5 rounded-full {getMonitoringBgColor(
                          nodeMetrics?.monitoring,
                        )}"
                      ></span>
                      <span
                        class="text-sm font-medium {getMonitoringTextColor(
                          nodeMetrics?.monitoring,
                        )}"
                      >
                        {getMonitoringLabel(nodeMetrics?.monitoring)}
                      </span>
                    </div>
                    {#if nodeMetrics?.monitoringError}
                      <span
                        class="text-xs text-muted-foreground max-w-[16rem] truncate"
                        title={nodeMetrics.monitoringError}
                      >
                        {nodeMetrics.monitoringError}
                      </span>
                    {/if}
                  </div>
                </div>

                {#if nodeMetrics?.observations && nodeMetrics.observations.length > 1}
                  <div class="border-t border-border/60 pt-3 space-y-2">
                    <div class="flex items-center justify-between">
                      <span class="text-xs uppercase tracking-wide text-muted-foreground">
                        Monitoring paths
                      </span>
                      {#if nodeMetrics.redundancy}
                        <span class="text-xs text-muted-foreground">
                          {nodeMetrics.redundancy.healthySources}/{nodeMetrics.redundancy
                            .reportingSources}
                          healthy
                        </span>
                      {/if}
                    </div>
                    {#each nodeMetrics.observations as observation (observation.source.id)}
                      <div class="flex items-start justify-between gap-3 text-xs">
                        <div class="min-w-0">
                          <div class="truncate text-foreground" title={observation.source.name}>
                            {observation.source.name}
                          </div>
                          {#if observation.sample.monitoringError}
                            <div
                              class="truncate text-muted-foreground max-w-[15rem]"
                              title={observation.sample.monitoringError}
                            >
                              {observation.sample.monitoringError}
                            </div>
                          {/if}
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                          <span
                            class="w-2 h-2 rounded-full {getMonitoringBgColor(
                              observation.sample.monitoring,
                            )}"
                          ></span>
                          <span class={getMonitoringTextColor(observation.sample.monitoring)}>
                            {getMonitoringLabel(observation.sample.monitoring)}
                          </span>
                        </div>
                      </div>
                    {/each}
                  </div>
                {/if}
              {/if}

              <!-- Device Info -->
              <div class="flex flex-wrap gap-2 text-xs text-muted-foreground">
                {#if nodeData.node.spec?.type}
                  <span class="bg-background px-2 py-1 rounded">{nodeData.node.spec.type}</span>
                {/if}
                {#if nodeData.node.spec?.vendor}
                  <span class="bg-background px-2 py-1 rounded">{nodeData.node.spec.vendor}</span>
                {/if}
                {#if nodeData.node.spec?.model}
                  <span class="bg-background px-2 py-1 rounded">{nodeData.node.spec.model}</span>
                {/if}
                {#if !nodeData.node.spec?.type && !nodeData.node.spec?.vendor && !nodeData.node.spec?.model}
                  <span class="text-muted-foreground italic">No device info</span>
                {/if}
              </div>

              <!-- NetBox Link -->
              {#if netboxDeviceUrl}
                <a
                  href={netboxDeviceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
                >
                  <CubeIcon size={12} />
                  View in NetBox
                  <ArrowSquareOutIcon size={10} />
                </a>
              {/if}
            </div>

            {#if nodeData.node.ports?.length}
              <details class="bg-muted/30 rounded-lg p-4 space-y-3">
                <summary class="cursor-pointer text-sm font-medium">
                  Interfaces ({nodeData.node.ports.length})
                </summary>
                <div class="max-h-64 overflow-auto space-y-2">
                  {#each nodeData.node.ports as port (port.id)}
                    <div class="border-b border-border/60 pb-2 text-xs">
                      <div class="flex justify-between gap-2">
                        <button
                          class="font-mono text-primary hover:underline"
                          onclick={() => {
                            metricsSearchQuery = port.interfaceName ?? port.label ?? port.id
                            metricsExpanded = true
                          }}
                        >
                          {port.interfaceName ?? port.label ?? port.id}
                        </button>
                        <span>{port.speed ?? ''}</span>
                      </div>
                      {#if port.notes}
                        <p class="text-muted-foreground break-words">{port.notes}</p>
                      {/if}
                    </div>
                  {/each}
                </div>
              </details>
            {/if}
            {#if Array.isArray(nodeData.node.metadata?.['sourceDiagnostics'])}
              <details class="bg-muted/30 rounded-lg p-4 space-y-2">
                <summary class="cursor-pointer text-sm font-medium">Source diagnostics</summary>
                {#each nodeData.node.metadata['sourceDiagnostics'] as diagnostic}
                  {#if typeof diagnostic === 'string'}
                    <p class="text-xs text-muted-foreground">{diagnostic}</p>
                  {/if}
                {/each}
              </details>
            {/if}

            <!-- Discovery (observation-model identity + provenance) -->
            {#if nodeData.node.identity || nodeData.node.provenance}
              <div class="bg-muted/30 rounded-lg p-4 space-y-2">
                <div class="flex items-center justify-between">
                  <span class="text-xs uppercase tracking-wide text-muted-foreground">
                    Discovery
                  </span>
                  {#if nodeData.node.provenance?.state}
                    {@const state = nodeData.node.provenance.state}
                    <span
                      class="text-xs font-medium {state === 'confirmed'
                        ? 'text-green-600 dark:text-green-400'
                        : state === 'conflicting'
                          ? 'text-amber-600 dark:text-amber-400'
                          : state === 'discovered-only'
                            ? 'text-blue-500 dark:text-blue-400'
                            : 'text-muted-foreground'}"
                    >
                      {state}
                    </span>
                  {/if}
                </div>

                {#if nodeData.node.provenance}
                  <div class="grid grid-cols-[80px_1fr] gap-x-2 gap-y-1 text-xs">
                    <span class="text-muted-foreground">source</span>
                    <span class="font-mono">{nodeData.node.provenance.source}</span>
                    {#if nodeData.node.provenance.observedAt}
                      <span class="text-muted-foreground">observed</span>
                      <span>
                        {new Date(nodeData.node.provenance.observedAt).toLocaleString()}
                      </span>
                    {/if}
                  </div>
                {/if}

                {#if nodeData.node.identity}
                  {@const id = nodeData.node.identity}
                  <div
                    class="grid grid-cols-[80px_1fr] gap-x-2 gap-y-1 text-xs pt-2 border-t border-border"
                  >
                    {#if id.mgmtIp}
                      <span class="text-muted-foreground">mgmtIp</span>
                      <span class="font-mono">{id.mgmtIp}</span>
                    {/if}
                    {#if id.chassisId}
                      <span class="text-muted-foreground">chassisId</span>
                      <span class="font-mono">{id.chassisId}</span>
                    {/if}
                    {#if id.sysName}
                      <span class="text-muted-foreground">sysName</span>
                      <span>{id.sysName}</span>
                    {/if}
                    {#if id.vendorIds}
                      <span class="text-muted-foreground">vendorIds</span>
                      <span class="font-mono break-all">
                        {Object.entries(id.vendorIds)
                          .map(([k, v]) => `${k}=${v}`)
                          .join(' / ')}
                      </span>
                    {/if}
                  </div>
                {/if}
              </div>
            {/if}

            <!-- Connected Links with Traffic -->
            {#if nodeData.connectedLinks.length > 0}
              <div class="space-y-2">
                <div class="flex items-center gap-2 text-sm font-medium">
                  <LinkIcon size={14} />
                  <span>Traffic ({nodeData.connectedLinks.length} links)</span>
                </div>
                <div class="border rounded-lg divide-y max-h-48 overflow-y-auto">
                  {#each nodeData.connectedLinks as link}
                    {@const isFrom = link.from.id === nodeData.node.id}
                    {@const otherNode = isFrom ? link.to : link.from}
                    {@const metrics = linkMetricsMap[link.id]}
                    <div class="p-3 space-y-1">
                      <div class="flex items-center justify-between">
                        <span class="text-sm font-medium flex items-center gap-1.5">
                          <span class="w-2 h-2 rounded-full {getStatusBgColor(metrics?.status)}"
                          ></span>
                          {isFrom ? '→' : '←'}
                          {otherNode.label}
                        </span>
                        {#if link.standard}
                          <span class="text-xs text-muted-foreground">{link.standard}</span>
                        {:else if metrics?.observations && metrics.observations.length > 1}
                          <span class="text-xs text-muted-foreground">
                            {metrics.observations.length}
                            sources
                          </span>
                        {/if}
                      </div>
                      {#if metrics?.inBps !== undefined || metrics?.outBps !== undefined}
                        <!-- Show actual traffic values -->
                        <div class="flex gap-4 text-xs">
                          <span class="text-muted-foreground">In:</span>
                          <span class="font-medium">{formatTraffic(metrics.inBps ?? 0)}</span>
                          <span class="text-muted-foreground">Out:</span>
                          <span class="font-medium">{formatTraffic(metrics.outBps ?? 0)}</span>
                        </div>
                        <!-- Utilization bar if available -->
                        {#if metrics.utilization !== undefined && metrics.utilization > 0}
                          <div class="flex items-center gap-2 text-xs">
                            <div class="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                              <div
                                class="h-full rounded-full transition-all {metrics.utilization > 80
                                  ? 'bg-destructive'
                                  : metrics.utilization > 50
                                    ? 'bg-warning'
                                    : 'bg-success'}"
                                style="width: {Math.min(metrics.utilization, 100)}%"
                              ></div>
                            </div>
                            <span class="text-muted-foreground w-12 text-right">
                              {formatUtilization(metrics.utilization)}
                            </span>
                          </div>
                        {/if}
                      {:else}
                        <div class="text-xs text-muted-foreground italic">No traffic data</div>
                      {/if}
                    </div>
                  {/each}
                </div>
              </div>
            {:else}
              <div class="text-sm text-muted-foreground text-center py-4">No connected links</div>
            {/if}

            <!-- Discovered Metrics Section (expandable) -->
            {#if hasMetricsSource && currentNodeMapping?.hostId}
              <div class="space-y-2">
                <button
                  class="flex items-center gap-2 text-sm font-medium w-full hover:text-primary transition-colors"
                  onclick={handleMetricsToggle}
                >
                  {#if metricsExpanded}
                    <CaretDownIcon size={14} />
                  {:else}
                    <CaretRightIcon size={14} />
                  {/if}
                  <ChartLineIcon size={14} />
                  <span>All Metrics</span>
                  {#if discoveredMetrics.length > 0}
                    <span class="text-xs text-muted-foreground">({discoveredMetrics.length})</span>
                  {/if}
                </button>

                {#if metricsExpanded}
                  <div class="border rounded-lg">
                    {#if metricsLoadStatus === 'loading'}
                      <div class="flex items-center justify-center py-8">
                        <div
                          class="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin"
                        ></div>
                        <span class="ml-2 text-sm text-muted-foreground">Loading metrics...</span>
                      </div>
                    {:else if metricsLoadStatus === 'error'}
                      <div class="p-3 text-sm">
                        <p class="text-destructive">{metricsError}</p>
                        <button
                          class="text-xs text-primary hover:underline mt-1"
                          onclick={loadDiscoveredMetrics}
                        >
                          Retry
                        </button>
                      </div>
                    {:else if metricsLoadStatus === 'loaded' && discoveredMetrics.length === 0}
                      <div class="p-3 text-sm text-muted-foreground text-center">
                        No metrics found
                      </div>
                    {:else if metricsLoadStatus === 'idle'}
                      <div class="p-3 text-sm text-muted-foreground text-center">
                        {#if $mappingStore.loading}
                          Resolving metrics source...
                        {:else if !metricsTarget}
                          Metrics source for this mapping is unavailable
                        {:else}
                          Preparing metrics...
                        {/if}
                      </div>
                    {:else if discoveredMetrics.length > 0}
                      <!-- Search -->
                      <div class="p-2 border-b">
                        <div class="relative">
                          <MagnifyingGlassIcon
                            size={14}
                            class="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground"
                          />
                          <input
                            type="text"
                            placeholder="Search metrics..."
                            class="w-full pl-7 pr-2 py-1 text-xs bg-background border rounded focus:outline-none focus:ring-1 focus:ring-ring"
                            bind:value={metricsSearchQuery}
                          />
                        </div>
                      </div>

                      <!-- Metrics List -->
                      <div class="max-h-64 overflow-y-auto divide-y">
                        {#each filteredMetrics as metric}
                          <div class="p-2 hover:bg-muted/30 text-xs space-y-1">
                            <div class="flex items-start justify-between gap-2">
                              <div class="font-mono font-medium text-foreground break-all">
                                {metric.name}
                              </div>
                              <div class="font-mono text-right flex-shrink-0 tabular-nums">
                                {formatMetricValue(metric.value)}
                              </div>
                            </div>
                            {#if metric.help}
                              <div class="text-muted-foreground">{metric.help}</div>
                            {/if}
                            {#if Object.keys(metric.labels).length > 0}
                              <div class="flex flex-wrap gap-1">
                                {#each Object.entries(metric.labels) as [key, value]}
                                  <span class="bg-muted px-1.5 py-0.5 rounded text-[10px]">
                                    {key}=<span class="text-muted-foreground">{value}</span>
                                  </span>
                                {/each}
                              </div>
                            {/if}
                          </div>
                        {/each}
                      </div>

                      {#if metricsSearchQuery && filteredMetrics.length === 0}
                        <div class="p-3 text-sm text-muted-foreground text-center">
                          No metrics match your search
                        </div>
                      {/if}
                    {/if}
                  </div>
                {/if}
              </div>
            {/if}

            <!-- No metrics source warning -->
            {#if !hasMetricsSource}
              <div
                class="flex items-start gap-2 p-3 bg-warning/10 border border-warning/20 rounded-lg text-sm"
              >
                <WarningIcon size={16} class="text-warning mt-0.5 flex-shrink-0" />
                <div class="space-y-1">
                  <p class="font-medium text-warning">No metrics source configured</p>
                  <p class="text-xs text-muted-foreground">
                    Configure a data source to see live metrics.
                  </p>
                  <a
                    href="/topologies/{topologyId}/sources"
                    class="text-xs text-primary hover:underline"
                  >
                    Configure Data Sources
                  </a>
                </div>
              </div>
            {/if}
          </div>
        </Dialog.Body>

        <Dialog.Footer>
          <Button variant="outline" onclick={handleClose}>Close</Button>
          <Button variant="outline" onclick={() => (mode = 'mapping')}>
            <GearSixIcon size={16} class="mr-1" />
            Configure Mapping
          </Button>
        </Dialog.Footer>
      {:else}
        <!-- MAPPING VIEW -->
        <Dialog.Body>
          <div class="space-y-4">
            <!-- Current mapping status -->
            <div class="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
              <span class="text-sm">Current mapping:</span>
              {#if currentNodeMapping?.hostId}
                <span class="text-sm font-medium flex items-center gap-1">
                  <CheckCircleIcon size={14} class="text-success" />
                  {currentNodeMapping.hostName || currentNodeMapping.hostId}
                </span>
              {:else}
                <span class="text-sm text-muted-foreground flex items-center gap-1">
                  <LinkBreakIcon size={14} />
                  Not mapped
                </span>
              {/if}
            </div>

            <!-- Host Selection -->
            <div class="space-y-2">
              <span class="text-sm font-medium">Select Host</span>

              {#if !hasMetricsSource}
                <div
                  class="flex items-start gap-2 p-3 bg-warning/10 border border-warning/20 rounded-lg text-sm"
                >
                  <WarningIcon size={16} class="text-warning mt-0.5 flex-shrink-0" />
                  <div class="space-y-1">
                    <p class="font-medium text-warning">No metrics source configured</p>
                    <a
                      href="/topologies/{topologyId}/sources"
                      class="text-xs text-primary hover:underline"
                    >
                      Configure Data Sources
                    </a>
                  </div>
                </div>
              {:else if loadingHosts}
                <div class="flex items-center justify-center py-8">
                  <div
                    class="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin"
                  ></div>
                  <span class="ml-2 text-sm text-muted-foreground">Loading hosts...</span>
                </div>
              {:else}
                <!-- Search -->
                <div class="relative">
                  <MagnifyingGlassIcon
                    size={16}
                    class="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    type="text"
                    placeholder="Search hosts..."
                    class="w-full pl-9 pr-3 py-2 text-sm bg-background border rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
                    bind:value={searchQuery}
                  />
                </div>

                <!-- Host List (grouped by source when 2+ sources are attached) -->
                <div class="max-h-48 overflow-y-auto border rounded-md">
                  {#if filteredHosts.length === 0}
                    <div class="p-3 text-sm text-muted-foreground text-center">
                      {searchQuery ? 'No hosts match your search' : 'No hosts available'}
                    </div>
                  {:else}
                    <div class="divide-y">
                      {#each groupedFilteredHosts as group}
                        {#if groupedFilteredHosts.length > 1}
                          <div
                            class="px-2 py-1 text-[10px] uppercase tracking-wider text-muted-foreground bg-muted/30 sticky top-0"
                          >
                            {group.sourceName}
                          </div>
                        {/if}
                        {#each group.items as host}
                          <label
                            class="flex items-center gap-3 p-2 hover:bg-muted/50 cursor-pointer transition-colors"
                          >
                            <input
                              type="radio"
                              name="host"
                              value={host.id}
                              bind:group={selectedHostId}
                              class="w-4 h-4"
                            />
                            <div class="flex-1 min-w-0">
                              <div class="text-sm font-medium truncate">
                                {host.displayName || host.name}
                              </div>
                              {#if host.ip}
                                <div class="text-xs text-muted-foreground">{host.ip}</div>
                              {/if}
                            </div>
                            {#if host.status === 'up'}
                              <span class="w-2 h-2 bg-success rounded-full flex-shrink-0"></span>
                            {:else if host.status === 'down'}
                              <span class="w-2 h-2 bg-destructive rounded-full flex-shrink-0"
                              ></span>
                            {/if}
                          </label>
                        {/each}
                      {/each}
                    </div>
                  {/if}
                </div>

                {#if selectedHostId}
                  <button
                    class="text-xs text-muted-foreground hover:text-foreground"
                    onclick={handleClear}
                  >
                    Clear selection
                  </button>
                {/if}
              {/if}
            </div>
          </div>
        </Dialog.Body>

        <Dialog.Footer>
          <Button variant="outline" onclick={() => (mode = 'status')}>Cancel</Button>
          <Button onclick={handleSave} disabled={saving || !hasMetricsSource}>
            {#if saving}
              <span
                class="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin mr-2"
              ></span>
            {/if}
            Save
          </Button>
        </Dialog.Footer>
      {/if}
    {/if}
  </Dialog.Content>
</Dialog.Root>
