<script lang="ts">
  import { goto } from '$app/navigation'
  import { page } from '$app/state'
  import type { HardwareProperties } from '@shumoku/catalog'
  import { classifyIcon } from '@shumoku/core'
  import { sanitizeInlineIcon } from '@shumoku/renderer'
  import { Dialog } from 'bits-ui'
  import { ArrowClockwise, ArrowLeft, GitBranch, Trash, X } from 'phosphor-svelte'
  import ResyncDiffDialog from '#lib/components/ResyncDiffDialog.svelte'
  import { Badge } from '#lib/components/ui/badge/index.js'
  import { Button } from '#lib/components/ui/button/index.js'
  import * as Card from '#lib/components/ui/card/index.js'
  import * as Table from '#lib/components/ui/table/index.js'
  import { diagramState } from '#lib/context.svelte.js'
  import { assetStore } from '#lib/state/assets.svelte.js'
  import type { ResyncPreview } from '#lib/state/resync-diff.js'
  import { productLabel } from '#lib/types.js'

  const projectId = $derived(page.params.id ?? '')
  const productId = $derived(page.params.productId ?? '')
  const product = $derived(diagramState.products.find((p) => p.id === productId))

  let removeOpen = $state(false)

  const placed = $derived(diagramState.placedCount(productId))
  const required = $derived(diagramState.requiredCount(productId))
  const diff = $derived(required - placed)
  const headerIcon = $derived(classifyIcon(product?.icon))

  // List of node bindings for this product
  const placedNodes = $derived.by(() => {
    if (!product) return []
    const nodes: Array<{ id: string; label: string; parent?: string }> = []
    for (const [id, node] of diagramState.nodes) {
      if (node.productId === productId) {
        const label = Array.isArray(node.label) ? node.label[0] : (node.label ?? id)
        nodes.push({ id, label: label || id, parent: node.parent })
      }
    }
    return nodes.sort((a, b) => a.label.localeCompare(b.label))
  })

  // List of link endpoints (modules + cables) for this product
  const linkBindings = $derived.by(() => {
    if (!product) return []
    const out: Array<{ kind: 'module' | 'cable'; linkId: string; detail: string }> = []
    for (const link of diagramState.links) {
      if (!link.id) continue
      for (const side of ['from', 'to'] as const) {
        if (link[side].plug?.module?.productId === productId) {
          out.push({
            kind: 'module',
            linkId: link.id,
            detail: `${link[side].node}:${link[side].port} (${side})`,
          })
        }
      }
      if (link.cable?.productId === productId) {
        out.push({
          kind: 'cable',
          linkId: link.id,
          detail: `${link.from.node} ↔ ${link.to.node}`,
        })
      }
    }
    return out
  })

  function setRequiredQty(value: string) {
    if (!product) return
    const trimmed = value.trim()
    if (trimmed === '') {
      diagramState.updateProduct(product.id, { requiredQty: undefined })
      return
    }
    const n = Number(trimmed)
    if (!Number.isFinite(n) || n < 0) return
    diagramState.updateProduct(product.id, { requiredQty: Math.floor(n) })
  }

  function confirmRemove() {
    if (!product) return
    diagramState.removeProduct(product.id)
    removeOpen = false
    goto(`/project/${projectId}/materials`)
  }

  async function handleIconUpload(e: Event) {
    if (!product) return
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    // SVG → inline text (small, snapshot-friendly). Raster → AssetStore
    // returns a blob URL backed by content-addressed bytes.
    const value = await assetStore.putUserImage(file)
    diagramState.updateProduct(product.id, { icon: value || undefined })
    input.value = ''
  }

  function clearIcon() {
    if (!product) return
    diagramState.updateProduct(product.id, { icon: undefined })
  }

  // === Resync from catalog ===
  let resyncStatus = $state<{ kind: 'idle' } | { kind: 'done'; touched: number; at: number }>({
    kind: 'idle',
  })
  let resyncDialogOpen = $state(false)
  let resyncPreview = $state<ResyncPreview | null>(null)
  function openResyncDialog() {
    if (!product || product.kind !== 'device' || !product.catalogId) return
    resyncPreview = diagramState.previewResyncProductFromCatalog(product.id)
    resyncDialogOpen = true
  }
  function applyResync() {
    if (!product || product.kind !== 'device' || !product.catalogId) return
    const touched = diagramState.resyncProductFromCatalog(product.id)
    resyncStatus = { kind: 'done', touched, at: Date.now() }
  }
  const formattedSyncTimestamp = $derived.by(() => {
    if (product?.kind !== 'device') return null
    const iso = product.catalogSyncedAt
    if (!iso) return null
    try {
      return new Date(iso).toLocaleString()
    } catch {
      return iso
    }
  })

  const labelClass = 'text-[10px] font-medium text-muted-foreground uppercase tracking-wider'

  // === Device-specific render data ===

  const hwProperties = $derived.by<HardwareProperties | null>(() => {
    if (product?.kind !== 'device' || product.spec.kind !== 'hardware') return null
    return (product.properties as HardwareProperties | undefined) ?? null
  })

  // Ports grouped by interfaceName-share key. Two ports sharing an
  // interface are a combo group (RJ45/SFP exclusive); SW-HUB jacks
  // share an interface across all 8 banks. Grouping reduces visual
  // noise (one row per logical interface, with the RJ45/SFP variants
  // shown as comma-joined connector list).
  const portRows = $derived.by(() => {
    if (product?.kind !== 'device' || !product.ports) return []
    return product.ports.map((p) => ({
      id: p.id,
      label: p.label,
      faceplate: p.faceplateLabel,
      iface: p.interfaceName,
      role: p.role,
      speed: p.speed,
      connectors: p.connectors ?? [],
      poe: p.poe,
    }))
  })

  function formatDim(d: { w: number; d: number; h: number } | undefined): string {
    if (!d) return '—'
    return `${d.w} × ${d.d} × ${d.h} mm`
  }
  function formatTemp(t: { min: number; max: number } | undefined): string {
    if (!t) return '—'
    return `${t.min}…${t.max} °C`
  }
  function joinList(xs: readonly string[] | undefined, sep = ', ', max = 8): string {
    if (!xs?.length) return '—'
    if (xs.length <= max) return xs.join(sep)
    return `${xs.slice(0, max).join(sep)} +${xs.length - max}`
  }
</script>

<div class="mb-4 flex items-center gap-3">
  <Button variant="ghost" size="sm" onclick={() => goto(`/project/${projectId}/materials`)}>
    <ArrowLeft class="mr-1 h-3.5 w-3.5" />
    Materials
  </Button>
</div>

{#if !product}
  <Card.Root class="py-16">
    <Card.Content class="flex flex-col items-center text-center text-muted-foreground">
      <p class="mb-1 text-sm">Product not found.</p>
      <p class="text-xs">It may have been removed. Return to the Materials list.</p>
    </Card.Content>
  </Card.Root>
{:else}
  <div class="mb-6 flex items-start justify-between gap-4">
    <div class="flex min-w-0 items-start gap-3">
      <div
        class="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border bg-muted/40 text-muted-foreground"
      >
        {#if headerIcon?.kind === 'inline'}
          <svg
            width="32"
            height="32"
            viewBox="0 0 24 24"
            fill="currentColor"
            role="img"
            aria-label="product icon"
          >
            {@html sanitizeInlineIcon(headerIcon.svg)}
          </svg>
        {:else if headerIcon?.kind === 'url'}
          <img src={headerIcon.url} alt="product icon" class="h-8 w-8 object-contain" />
        {:else}
          <span class="text-[10px]">no icon</span>
        {/if}
      </div>
      <div class="min-w-0">
        <div class="mb-1 flex items-center gap-2">
          <Badge variant="secondary">
            {product.kind === 'device' ? product.spec.kind : product.kind}
          </Badge>
          {#if product.catalogId}
            <Badge variant="default" title={product.catalogId}>catalog</Badge>
          {:else}
            <Badge variant="outline">custom</Badge>
          {/if}
        </div>
        <h1 class="truncate font-mono text-lg font-semibold">{productLabel(product)}</h1>
        {#if product.catalogId}
          <p class="truncate font-mono text-xs text-muted-foreground">{product.catalogId}</p>
        {/if}
      </div>
    </div>
    <Button
      variant="outline"
      size="sm"
      onclick={() => {
        removeOpen = true
      }}
    >
      <Trash class="mr-1 h-3.5 w-3.5 text-destructive" />
      Remove
    </Button>
  </div>

  <!-- Quantity panel -->
  <div class="mb-6 grid grid-cols-3 gap-2">
    <Card.Root class="py-0">
      <Card.Content class="px-3 py-2.5">
        <div class={labelClass}>Placed</div>
        <div class="font-mono text-lg font-semibold">{placed}</div>
        <div class="mt-0.5 text-[10px] text-muted-foreground">read-only · derived</div>
      </Card.Content>
    </Card.Root>
    <Card.Root class="py-0">
      <Card.Content class="px-3 py-2.5">
        <div class={labelClass}>Required</div>
        <div class="mt-0.5 flex items-center gap-1">
          <input
            type="number"
            min="0"
            inputmode="numeric"
            placeholder={String(placed)}
            class="w-20 rounded border border-input bg-background px-1.5 py-0.5 font-mono text-base font-semibold outline-none focus:ring-1 focus:ring-ring"
            value={product.requiredQty ?? ''}
            onchange={(e) => setRequiredQty((e.target as HTMLInputElement).value)}
          />
        </div>
        <div class="mt-0.5 text-[10px] text-muted-foreground">empty = follow placed</div>
      </Card.Content>
    </Card.Root>
    <Card.Root class="py-0">
      <Card.Content class="px-3 py-2.5">
        <div class={labelClass}>Diff</div>
        <div
          class="font-mono text-lg font-semibold {diff > 0
            ? 'text-amber-600'
            : diff < 0
              ? 'text-rose-600'
              : 'text-muted-foreground'}"
        >
          {diff > 0 ? `+${diff}` : diff}
        </div>
        <div class="mt-0.5 text-[10px] text-muted-foreground">
          {#if diff > 0}
            {diff}
            more needed
          {:else if diff < 0}
            {Math.abs(diff)}
            over
          {:else}
            match
          {/if}
        </div>
      </Card.Content>
    </Card.Root>
  </div>

  <!-- Spec details — only for module / cable; device header already shows kind/vendor/identifier -->
  {#if product.kind !== 'device'}
    <Card.Root class="mb-6 py-0">
      <Card.Content class="px-5 py-4">
        <div class="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          Spec
        </div>
        <dl class="grid grid-cols-[8rem_1fr] gap-y-1.5 text-xs">
          <dt class="text-muted-foreground">Kind</dt>
          <dd class="font-mono">{product.kind}</dd>

          {#if product.kind === 'module'}
            <dt class="text-muted-foreground">Vendor</dt>
            <dd class="font-mono">{product.spec.vendor ?? '—'}</dd>
            <dt class="text-muted-foreground">MPN</dt>
            <dd class="font-mono">{product.spec.mpn ?? '—'}</dd>
            <dt class="text-muted-foreground">Standard</dt>
            <dd class="font-mono">{product.spec.standard}</dd>
            {#if product.spec.formFactor}
              <dt class="text-muted-foreground">Form factor</dt>
              <dd class="font-mono">{product.spec.formFactor}</dd>
            {/if}
            {#if product.spec.reach_m}
              <dt class="text-muted-foreground">Reach</dt>
              <dd class="font-mono">{product.spec.reach_m} m</dd>
            {/if}
          {:else}
            <dt class="text-muted-foreground">Vendor</dt>
            <dd class="font-mono">{product.spec.vendor ?? '—'}</dd>
            <dt class="text-muted-foreground">MPN</dt>
            <dd class="font-mono">{product.spec.mpn ?? '—'}</dd>
            <dt class="text-muted-foreground">Medium</dt>
            <dd class="font-mono">{product.spec.medium}</dd>
            {#if product.spec.category}
              <dt class="text-muted-foreground">Category</dt>
              <dd class="font-mono">{product.spec.category}</dd>
            {/if}
            {#if product.spec.length_m}
              <dt class="text-muted-foreground">Length</dt>
              <dd class="font-mono">{product.spec.length_m} m</dd>
            {/if}
          {/if}

          {#if product.notes}
            <dt class="text-muted-foreground">Notes</dt>
            <dd>{product.notes}</dd>
          {/if}
        </dl>
      </Card.Content>
    </Card.Root>
  {/if}

  <!-- Catalog sync (device products with catalogId only) -->
  {#if product.kind === 'device' && product.catalogId}
    <Card.Root class="mb-6 py-0">
      <Card.Content class="px-5 py-4">
        <div class="mb-2 flex items-center justify-between">
          <div class="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Catalog sync
          </div>
          <Button
            variant="outline"
            size="sm"
            onclick={openResyncDialog}
            title="Preview catalog changes, then optionally cascade them into all bound nodes"
          >
            <ArrowClockwise class="mr-1 h-3.5 w-3.5" />
            Resync from catalog…
          </Button>
        </div>
        <div class="text-xs text-muted-foreground">
          {#if formattedSyncTimestamp}
            Last synced <span class="font-mono text-foreground/80">{formattedSyncTimestamp}</span>
          {:else}
            Not yet synced.
          {/if}
          {#if product.ports?.length}
            ·
            <span class="font-mono">{product.ports.length}</span>
            port{product.ports.length === 1 ? '' : 's'}
            in snapshot
          {/if}
        </div>
        {#if resyncStatus.kind === 'done'}
          <div
            class="mt-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 px-2 py-1.5 text-[11px] text-emerald-700 dark:text-emerald-400"
          >
            Resynced. Updated <span class="font-mono">{resyncStatus.touched}</span> bound node{resyncStatus.touched ===
            1
              ? ''
              : 's'}. Existing port ids and edited labels preserved.
          </div>
        {/if}
      </Card.Content>
    </Card.Root>
  {/if}

  <!-- Ports snapshot — device only -->
  {#if product.kind === 'device' && portRows.length > 0}
    <Card.Root class="mb-6 py-0">
      <Card.Content class="px-5 py-4">
        <div class="mb-2 flex items-center justify-between">
          <div class="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Ports ({portRows.length})
          </div>
          <div class="text-[10px] text-muted-foreground">
            Snapshot from catalog. Bound nodes instantiate from this list and may override labels.
          </div>
        </div>
        <div class="overflow-x-auto">
          <Table.Root class="text-xs">
            <Table.Header>
              <Table.Row>
                <Table.Head class="w-16">Faceplate</Table.Head>
                <Table.Head>Label</Table.Head>
                <Table.Head>Interface</Table.Head>
                <Table.Head class="w-16">Role</Table.Head>
                <Table.Head class="w-16">Speed</Table.Head>
                <Table.Head>Connectors</Table.Head>
                <Table.Head class="w-12">PoE</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {#each portRows as row (row.id)}
                <Table.Row>
                  <Table.Cell class="font-mono">{row.faceplate ?? '—'}</Table.Cell>
                  <Table.Cell class="font-mono">{row.label || '—'}</Table.Cell>
                  <Table.Cell class="font-mono text-muted-foreground">
                    {row.iface ?? '—'}
                  </Table.Cell>
                  <Table.Cell class="text-muted-foreground">{row.role ?? '—'}</Table.Cell>
                  <Table.Cell class="font-mono">{row.speed ?? '—'}</Table.Cell>
                  <Table.Cell class="font-mono">
                    {row.connectors.length ? row.connectors.join(' / ') : '—'}
                  </Table.Cell>
                  <Table.Cell>{row.poe ? '✓' : ''}</Table.Cell>
                </Table.Row>
              {/each}
            </Table.Body>
          </Table.Root>
        </div>
      </Card.Content>
    </Card.Root>
  {/if}

  <!-- Hardware properties — power / switching / wireless / physical / management -->
  {#if hwProperties}
    {@const p = hwProperties}
    <div class="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
      {#if p.power}
        <Card.Root class="py-0">
          <Card.Content class="px-5 py-4">
            <div
              class="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              Power
            </div>
            <dl class="grid grid-cols-[7rem_1fr] gap-y-1 text-xs">
              {#if p.power.max_draw_w !== undefined}
                <dt class="text-muted-foreground">Max draw</dt>
                <dd class="font-mono">{p.power.max_draw_w} W</dd>
              {/if}
              {#if p.power.idle_draw_w !== undefined}
                <dt class="text-muted-foreground">Idle</dt>
                <dd class="font-mono">{p.power.idle_draw_w} W</dd>
              {/if}
              {#if p.power.poe_in}
                <dt class="text-muted-foreground">PoE in</dt>
                <dd class="font-mono">
                  {p.power.poe_in.standard ?? '?'}
                  {#if p.power.poe_in.class !== undefined}
                    · class {p.power.poe_in.class}
                  {/if}
                  {#if p.power.poe_in.max_draw_w !== undefined}
                    · {p.power.poe_in.max_draw_w} W
                  {/if}
                </dd>
              {/if}
              {#if p.power.poe_out}
                <dt class="text-muted-foreground">PoE out</dt>
                <dd class="font-mono">
                  {p.power.poe_out.standard ?? '?'}
                  {#if p.power.poe_out.budget_w !== undefined}
                    · {p.power.poe_out.budget_w} W budget
                  {/if}
                  {#if p.power.poe_out.max_per_port_w !== undefined}
                    · {p.power.poe_out.max_per_port_w} W/port
                  {/if}
                  {#if p.power.poe_out.ports !== undefined}
                    · {p.power.poe_out.ports} ports
                  {/if}
                </dd>
              {/if}
            </dl>
          </Card.Content>
        </Card.Root>
      {/if}

      {#if p.switching}
        <Card.Root class="py-0">
          <Card.Content class="px-5 py-4">
            <div
              class="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              Switching
            </div>
            <dl class="grid grid-cols-[7rem_1fr] gap-y-1 text-xs">
              {#if p.switching.capacity_gbps !== undefined}
                <dt class="text-muted-foreground">Capacity</dt>
                <dd class="font-mono">{p.switching.capacity_gbps} Gbps</dd>
              {/if}
              {#if p.switching.forwarding_rate_mpps !== undefined}
                <dt class="text-muted-foreground">Forwarding</dt>
                <dd class="font-mono">{p.switching.forwarding_rate_mpps} Mpps</dd>
              {/if}
              {#if p.switching.mac_table_size !== undefined}
                <dt class="text-muted-foreground">MAC table</dt>
                <dd class="font-mono">{p.switching.mac_table_size.toLocaleString()}</dd>
              {/if}
              {#if p.switching.vlan_count !== undefined}
                <dt class="text-muted-foreground">VLANs</dt>
                <dd class="font-mono">{p.switching.vlan_count}</dd>
              {/if}
              {#if p.switching.jumbo_frame_bytes !== undefined}
                <dt class="text-muted-foreground">Jumbo</dt>
                <dd class="font-mono">{p.switching.jumbo_frame_bytes} B</dd>
              {/if}
              {#if p.switching.buffer_mb !== undefined}
                <dt class="text-muted-foreground">Buffer</dt>
                <dd class="font-mono">{p.switching.buffer_mb} MB</dd>
              {/if}
            </dl>
          </Card.Content>
        </Card.Root>
      {/if}

      {#if p.wireless}
        <Card.Root class="py-0">
          <Card.Content class="px-5 py-4">
            <div
              class="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              Wireless
            </div>
            <dl class="grid grid-cols-[7rem_1fr] gap-y-1 text-xs">
              {#if p.wireless.standard}
                <dt class="text-muted-foreground">Standard</dt>
                <dd class="font-mono">{p.wireless.standard}</dd>
              {/if}
              {#if p.wireless.radios !== undefined}
                <dt class="text-muted-foreground">Radios</dt>
                <dd class="font-mono">{p.wireless.radios}</dd>
              {/if}
              {#if p.wireless.mimo}
                <dt class="text-muted-foreground">MIMO</dt>
                <dd class="font-mono">{p.wireless.mimo}</dd>
              {/if}
              {#if p.wireless.bands}
                <dt class="text-muted-foreground">Bands</dt>
                <dd class="font-mono">{joinList(p.wireless.bands)}</dd>
              {/if}
              {#if p.wireless.max_data_rate_mbps !== undefined}
                <dt class="text-muted-foreground">Max rate</dt>
                <dd class="font-mono">{p.wireless.max_data_rate_mbps} Mbps</dd>
              {/if}
              {#if p.wireless.max_clients !== undefined}
                <dt class="text-muted-foreground">Max clients</dt>
                <dd class="font-mono">{p.wireless.max_clients}</dd>
              {/if}
              {#if p.wireless.antenna_type}
                <dt class="text-muted-foreground">Antenna</dt>
                <dd class="font-mono">{p.wireless.antenna_type}</dd>
              {/if}
            </dl>
          </Card.Content>
        </Card.Root>
      {/if}

      {#if p.physical}
        <Card.Root class="py-0">
          <Card.Content class="px-5 py-4">
            <div
              class="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              Physical
            </div>
            <dl class="grid grid-cols-[7rem_1fr] gap-y-1 text-xs">
              {#if p.physical.form_factor}
                <dt class="text-muted-foreground">Form factor</dt>
                <dd class="font-mono">{p.physical.form_factor}</dd>
              {/if}
              {#if p.physical.dimensions_mm}
                <dt class="text-muted-foreground">Dimensions</dt>
                <dd class="font-mono">{formatDim(p.physical.dimensions_mm)}</dd>
              {/if}
              {#if p.physical.weight_g !== undefined}
                <dt class="text-muted-foreground">Weight</dt>
                <dd class="font-mono">{p.physical.weight_g} g</dd>
              {/if}
              {#if p.physical.fanless !== undefined}
                <dt class="text-muted-foreground">Fanless</dt>
                <dd class="font-mono">{p.physical.fanless ? 'yes' : 'no'}</dd>
              {/if}
              {#if p.physical.operating_temp_c}
                <dt class="text-muted-foreground">Op. temp</dt>
                <dd class="font-mono">{formatTemp(p.physical.operating_temp_c)}</dd>
              {/if}
              {#if p.physical.mounting}
                <dt class="text-muted-foreground">Mounting</dt>
                <dd class="font-mono">{joinList(p.physical.mounting)}</dd>
              {/if}
              {#if p.physical.ip_rating}
                <dt class="text-muted-foreground">IP rating</dt>
                <dd class="font-mono">{p.physical.ip_rating}</dd>
              {/if}
            </dl>
          </Card.Content>
        </Card.Root>
      {/if}

      {#if p.management}
        <Card.Root class="py-0">
          <Card.Content class="px-5 py-4">
            <div
              class="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              Management
            </div>
            <dl class="grid grid-cols-[7rem_1fr] gap-y-1 text-xs">
              {#if p.management.layer !== undefined}
                <dt class="text-muted-foreground">Layer</dt>
                <dd class="font-mono">L{p.management.layer}</dd>
              {/if}
              {#if p.management.stackable !== undefined}
                <dt class="text-muted-foreground">Stackable</dt>
                <dd class="font-mono">
                  {p.management.stackable
                    ? `yes${p.management.stack_members_max ? ` (×${p.management.stack_members_max})` : ''}`
                    : 'no'}
                </dd>
              {/if}
              {#if p.management.image}
                <dt class="text-muted-foreground">Image</dt>
                <dd class="font-mono">{p.management.image}</dd>
              {/if}
              {#if p.management.dram_mb !== undefined}
                <dt class="text-muted-foreground">DRAM</dt>
                <dd class="font-mono">{p.management.dram_mb} MB</dd>
              {/if}
              {#if p.management.flash_mb !== undefined}
                <dt class="text-muted-foreground">Flash</dt>
                <dd class="font-mono">{p.management.flash_mb} MB</dd>
              {/if}
              {#if p.management.protocols}
                <dt class="text-muted-foreground">Protocols</dt>
                <dd class="font-mono text-[11px]">{joinList(p.management.protocols, ', ', 6)}</dd>
              {/if}
            </dl>
          </Card.Content>
        </Card.Root>
      {/if}
    </div>
  {/if}

  <!-- Notes (device only — module/cable show notes inside the Spec card) -->
  {#if product.kind === 'device' && product.notes}
    <Card.Root class="mb-6 py-0">
      <Card.Content class="px-5 py-4">
        <div class="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          Notes
        </div>
        <p class="whitespace-pre-wrap text-xs">{product.notes}</p>
      </Card.Content>
    </Card.Root>
  {/if}

  <!-- Icon edit -->
  <Card.Root class="mb-6 py-0">
    <Card.Content class="px-5 py-4">
      <div class="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        Icon
      </div>
      <div class="flex items-start gap-3">
        <div
          class="flex h-16 w-16 shrink-0 items-center justify-center rounded border bg-muted/30 text-muted-foreground"
        >
          {#if headerIcon?.kind === 'inline'}
            <svg
              width="40"
              height="40"
              viewBox="0 0 24 24"
              fill="currentColor"
              role="img"
              aria-label="icon preview"
            >
              {@html sanitizeInlineIcon(headerIcon.svg)}
            </svg>
          {:else if headerIcon?.kind === 'url'}
            <img src={headerIcon.url} alt="icon preview" class="h-10 w-10 object-contain" />
          {:else}
            <span class="text-[10px]">none</span>
          {/if}
        </div>
        <textarea
          class="h-20 flex-1 resize-none rounded border border-input bg-background px-2 py-1.5 font-mono text-xs outline-none focus:ring-1 focus:ring-ring"
          placeholder={'<path d="M..." /> または URL（空欄で削除）'}
          value={product.icon ?? ''}
          onchange={(e) => {
            const v = (e.target as HTMLTextAreaElement).value.trim()
            diagramState.updateProduct(product.id, { icon: v || undefined })
          }}></textarea>
      </div>
      <div class="mt-2 flex items-center gap-2">
        <label
          class="cursor-pointer rounded-md border border-input bg-background px-2 py-1 text-[11px] hover:bg-muted"
        >
          Upload SVG / image
          <input type="file" accept=".svg,image/*" class="hidden" onchange={handleIconUpload} />
        </label>
        {#if product.icon}
          <button
            type="button"
            class="text-[11px] text-muted-foreground hover:text-foreground"
            onclick={clearIcon}
          >
            Clear
          </button>
        {/if}
      </div>
      <p class="mt-1 text-[10px] text-muted-foreground">
        Inline SVG path (24×24 viewBox) または画像 URL。SVG ファイルは inline、PNG/JPG は data URL
        に変換。配置済みノードに即時反映される。
      </p>
    </Card.Content>
  </Card.Root>

  <!-- Placement listings -->
  <div class="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
    Bound to
  </div>
  {#if placedNodes.length === 0 && linkBindings.length === 0}
    <Card.Root class="py-8">
      <Card.Content class="text-center text-xs text-muted-foreground">
        No placements yet.
      </Card.Content>
    </Card.Root>
  {:else}
    <Card.Root class="py-0">
      <Table.Root>
        <Table.Header>
          <Table.Row>
            <Table.Head class="w-24">Where</Table.Head>
            <Table.Head>Detail</Table.Head>
            <Table.Head class="w-24"></Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each placedNodes as node}
            <Table.Row>
              <Table.Cell><Badge variant="default">node</Badge></Table.Cell>
              <Table.Cell>
                <div class="flex items-center gap-1 font-mono text-xs">
                  <GitBranch class="h-3 w-3 text-muted-foreground" />
                  {node.label}
                </div>
              </Table.Cell>
              <Table.Cell>
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={() => goto(`/project/${projectId}/diagram`)}
                >
                  Open
                </Button>
              </Table.Cell>
            </Table.Row>
          {/each}
          {#each linkBindings as link}
            <Table.Row>
              <Table.Cell><Badge variant="secondary">{link.kind}</Badge></Table.Cell>
              <Table.Cell class="font-mono text-xs">{link.detail}</Table.Cell>
              <Table.Cell>
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={() => goto(`/project/${projectId}/connections`)}
                >
                  Open
                </Button>
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    </Card.Root>
  {/if}
{/if}

<!-- Remove confirm dialog -->
<Dialog.Root bind:open={removeOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="fixed inset-0 z-40 bg-black/20 backdrop-blur-[2px] dark:bg-black/40" />
    <Dialog.Content
      class="fixed top-1/2 left-1/2 z-50 w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-popover shadow-2xl focus:outline-none"
    >
      <div class="flex items-center justify-between border-b px-5 py-4">
        <Dialog.Title class="text-sm font-semibold">Remove product?</Dialog.Title>
        <Dialog.Close
          class="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X class="h-4 w-4" />
        </Dialog.Close>
      </div>
      <Dialog.Description class="sr-only">Confirm product removal</Dialog.Description>
      <div class="space-y-3 px-5 py-4 text-sm">
        {#if product}
          <p>Remove <span class="font-mono">{productLabel(product)}</span>?</p>
          <div class="space-y-1 rounded-md bg-muted/40 p-3 text-xs">
            <div class="text-[10px] uppercase tracking-wider text-muted-foreground">
              Impact preview
            </div>
            {#if placedNodes.length > 0}
              <div>
                <span class="font-mono font-semibold text-amber-600">{placedNodes.length}</span>
                placed node{placedNodes.length === 1 ? '' : 's'}
                will lose their product binding
              </div>
            {/if}
            {#if linkBindings.length > 0}
              <div>
                <span class="font-mono font-semibold text-amber-600">{linkBindings.length}</span>
                link endpoint{linkBindings.length === 1 ? '' : 's'}
                will lose their product
              </div>
            {/if}
            {#if placedNodes.length === 0 && linkBindings.length === 0}
              <div class="text-muted-foreground">No diagram impact.</div>
            {/if}
          </div>
        {/if}
        <div class="flex justify-end gap-2 pt-2">
          <Button
            variant="outline"
            size="sm"
            onclick={() => {
              removeOpen = false
            }}
          >
            Cancel
          </Button>
          <Button variant="destructive" size="sm" onclick={confirmRemove}>Remove</Button>
        </div>
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

{#if product}
  <ResyncDiffDialog
    bind:open={resyncDialogOpen}
    productLabel={productLabel(product)}
    preview={resyncPreview}
    onConfirm={applyResync}
  />
{/if}
