<script lang="ts">
  import { goto } from '$app/navigation'
  import type { WheelChoice } from '@shumoku/renderer'
  /**
   * Settings — display preferences + danger zone for a topology.
   *
   * Used to be a 5-tab monolith holding Sources / Discovery / Mapping /
   * Resolved as well; those have all been promoted to siblings under
   * `/topologies/[id]/` (each its own subroute) because they're not
   * "settings" — they're workspaces. What remains here is genuinely
   * configuration: edge style, live-updates toggles, edit Manual
   * shortcut, delete.
   *
   * Statistics card stays because the layout's breadcrumb intentionally
   * doesn't carry node/edge counts (they're noise everywhere except
   * here, where the operator might be deciding whether the topology
   * is big enough to keep).
   */
  import { TrashIcon } from 'phosphor-svelte'
  import { onMount } from 'svelte'
  import { api } from '#lib/api.js'
  import { Button } from '#lib/components/ui/button/index.js'
  import { liveConnection, preferences, topologies } from '#lib/stores/index.js'
  import { useTopologyCtx } from '../_context.svelte'

  const ctx = useTopologyCtx()

  let hideDisconnected = $state(false)
  let deleting = $state(false)
  let resettingRegistry = $state(false)

  onMount(() => {
    void parseGraphSettings()
  })

  // Re-parse if the topology changes (e.g. user navigates [id]).
  $effect(() => {
    if (ctx.topology?.id) void parseGraphSettings()
  })

  /**
   * hideDisconnected is a project-level display pref, stored on the project
   * overlay (NOT a Manual source). Read/write via the topology display-settings
   * endpoint.
   */
  async function parseGraphSettings() {
    if (!ctx.topology?.id) return
    try {
      const settings = await api.topologies.displaySettings.get(ctx.topology.id)
      hideDisconnected = settings.hideDisconnected ?? false
    } catch {
      // Use defaults
    }
  }

  async function updateHideDisconnected(value: boolean) {
    if (!ctx.topology?.id) return
    hideDisconnected = value
    try {
      await api.topologies.displaySettings.set(ctx.topology.id, { hideDisconnected: value })
      // Changes the resolved node set → re-render the diagram.
      ctx.bumpRevision()
    } catch (e) {
      console.error('Failed to update hideDisconnected:', e)
    }
  }

  async function handleDelete() {
    if (!ctx.topology) return
    if (!confirm(`Delete topology "${ctx.topology.name}"? This action cannot be undone.`)) return
    deleting = true
    try {
      await topologies.delete(ctx.topology.id)
      goto('/topologies')
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to delete')
      deleting = false
    }
  }

  async function handleResetRegistry() {
    if (!ctx.topology) return
    const msg =
      `Reset entity registry for "${ctx.topology.name}"?\n\n` +
      'This permanently discards all stable entity ids and metrics mappings. ' +
      'Devices will be re-minted with new ids on the next sync. This cannot be undone.'
    if (!confirm(msg)) return
    resettingRegistry = true
    try {
      await api.topologies.resetRegistry(ctx.topology.id)
      ctx.bumpRevision()
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to reset registry')
    } finally {
      resettingRegistry = false
    }
  }
</script>

<div class="p-4 space-y-4">
  <!-- Statistics -->
  {#if ctx.renderData}
    <div class="card">
      <div class="card-header">
        <h2 class="font-medium text-theme-text-emphasis">Statistics</h2>
      </div>
      <div class="card-body">
        <div class="grid grid-cols-3 gap-4">
          <div class="bg-theme-bg rounded-lg p-3">
            <p class="text-xs text-theme-text-muted">Nodes</p>
            <p class="text-xl font-semibold text-theme-text-emphasis">{ctx.renderData.nodeCount}</p>
          </div>
          <div class="bg-theme-bg rounded-lg p-3">
            <p class="text-xs text-theme-text-muted">Edges</p>
            <p class="text-xl font-semibold text-theme-text-emphasis">{ctx.renderData.edgeCount}</p>
          </div>
          <div class="bg-theme-bg rounded-lg p-3">
            <p class="text-xs text-theme-text-muted">Updated</p>
            <p class="text-sm text-theme-text">
              {ctx.topology ? new Date(ctx.topology.updatedAt).toLocaleDateString() : '—'}
            </p>
          </div>
        </div>
      </div>
    </div>
  {/if}

  <!-- Display -->
  <div class="card">
    <div class="card-header">
      <h2 class="font-medium text-theme-text-emphasis">Display</h2>
    </div>
    <div class="card-body space-y-4">
      <label class="flex items-center justify-between cursor-pointer">
        <div>
          <p class="text-sm text-theme-text">Hide Disconnected Nodes</p>
          <p class="text-xs text-theme-text-muted">Drop any node that has no links</p>
        </div>
        <input
          type="checkbox"
          class="toggle"
          checked={hideDisconnected}
          onchange={(e) => updateHideDisconnected(e.currentTarget.checked)}
        />
      </label>

      <hr class="border-theme-border" />

      <label class="flex items-center justify-between gap-4">
        <div>
          <p class="text-sm text-theme-text">Mouse Wheel</p>
          <p class="text-xs text-theme-text-muted">
            Scroll moves the diagram (as on a trackpad); Ctrl/⌘ + wheel and pinch zoom either way.
            Dashboard widgets leave the wheel to the page. Saved in this browser.
          </p>
        </div>
        <select
          class="px-2 py-1 bg-theme-bg-canvas border border-theme-border rounded text-sm text-theme-text"
          value={preferences.wheelBehavior}
          onchange={(e) => (preferences.wheelBehavior = e.currentTarget.value as WheelChoice)}
        >
          <option value="pan">Scroll</option>
          <option value="zoom">Zoom</option>
        </select>
      </label>

      <hr class="border-theme-border" />

      <div class="flex items-center justify-between">
        <div>
          <p class="text-sm text-theme-text">Connection Status</p>
          <p class="text-xs text-theme-text-muted">Real-time data stream</p>
        </div>
        <div class="flex items-center gap-2">
          {#if liveConnection.connected}
            <span class="w-2 h-2 bg-success rounded-full animate-pulse"></span>
            <span class="text-xs text-success font-medium">Live</span>
          {:else}
            <span class="w-2 h-2 bg-theme-text-muted rounded-full"></span>
            <span class="text-xs text-theme-text-muted">Offline</span>
          {/if}
        </div>
      </div>

      <label class="flex items-center justify-between cursor-pointer">
        <div>
          <p class="text-sm text-theme-text">Live Updates</p>
          <p class="text-xs text-theme-text-muted">Connect to metrics server</p>
        </div>
        <input
          type="checkbox"
          class="toggle"
          checked={preferences.liveUpdates}
          onchange={(e) => (preferences.liveUpdates = e.currentTarget.checked)}
        />
      </label>

      <label
        class="flex items-center justify-between cursor-pointer {!preferences.liveUpdates
          ? 'opacity-50'
          : ''}"
      >
        <div>
          <p class="text-sm text-theme-text">Traffic Flow</p>
          <p class="text-xs text-theme-text-muted">Show link utilization colors</p>
        </div>
        <input
          type="checkbox"
          class="toggle"
          checked={preferences.showTrafficFlow}
          disabled={!preferences.liveUpdates}
          onchange={(e) => (preferences.showTrafficFlow = e.currentTarget.checked)}
        />
      </label>

      <label
        class="flex items-center justify-between cursor-pointer {!preferences.liveUpdates
          ? 'opacity-50'
          : ''}"
      >
        <div>
          <p class="text-sm text-theme-text">Node Status</p>
          <p class="text-xs text-theme-text-muted">Show up/down indicators</p>
        </div>
        <input
          type="checkbox"
          class="toggle"
          checked={preferences.showNodeStatus}
          disabled={!preferences.liveUpdates}
          onchange={(e) => (preferences.showNodeStatus = e.currentTarget.checked)}
        />
      </label>
    </div>
  </div>

  <!-- Danger zone -->
  <div class="card border-danger/30">
    <div class="card-header">
      <h2 class="font-medium text-danger">Danger Zone</h2>
    </div>
    <div class="card-body space-y-4">
      <div>
        <p class="text-sm text-theme-text font-medium mb-0.5">Reset Entity Registry</p>
        <p class="text-xs text-theme-text-muted mb-2">
          Permanently discards all stable entity ids and metrics mappings. Devices will be re-minted
          on the next sync. Use only if the registry is in an inconsistent state.
        </p>
        <Button
          variant="destructive"
          class="w-full justify-center"
          onclick={handleResetRegistry}
          disabled={resettingRegistry}
        >
          {#if resettingRegistry}
            <span
              class="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin mr-2"
            ></span>
          {/if}
          Reset Registry
        </Button>
      </div>

      <hr class="border-danger/20" />

      <div>
        <p class="text-xs text-theme-text-muted mb-3">
          Once deleted, this topology cannot be recovered.
        </p>
        <Button
          variant="destructive"
          class="w-full justify-center"
          onclick={handleDelete}
          disabled={deleting}
        >
          {#if deleting}
            <span
              class="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin mr-2"
            ></span>
          {:else}
            <TrashIcon size={16} class="mr-2" />
          {/if}
          Delete Topology
        </Button>
      </div>
    </div>
  </div>
</div>
