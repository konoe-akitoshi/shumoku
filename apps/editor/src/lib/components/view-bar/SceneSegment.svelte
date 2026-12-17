<script lang="ts">
  import { goto } from '$app/navigation'
  import { page } from '$app/state'
  import { MapPin } from 'phosphor-svelte'
  import { diagramState } from '#lib/context.svelte.js'
  import { isPhysicalSubgraph } from '#lib/scene/scope.js'
  import { segmentClass } from './segment'

  // Scene view button. The scope is whatever Hierarchy has currently
  // focused — Hierarchy is the single picker for "which subgraph".
  // Navigates to /project/[id]/scene[?focus=<id>] preserving focus.
  let { active = false }: { active?: boolean } = $props()

  const sheetId = $derived(page.url.searchParams.get('focus') || null)
  const subgraph = $derived(sheetId ? diagramState.subgraphs.get(sheetId) : undefined)
  // Scene view only makes sense for physical subgraphs (a logical
  // service group has no floor plan). Disable when focused subgraph
  // is logical.
  const allowed = $derived(!subgraph || isPhysicalSubgraph(subgraph))

  function selectScene() {
    if (!allowed) return
    const projectId = page.params.id
    const target = `/project/${projectId}/scene${sheetId ? `?focus=${encodeURIComponent(sheetId)}` : ''}`
    goto(target)
  }
</script>

<button
  type="button"
  class={segmentClass(active)}
  title={allowed ? 'Scene' : 'Scene view is only available for physical subgraphs'}
  disabled={!allowed}
  onclick={selectScene}
>
  <MapPin class="h-3.5 w-3.5 {allowed ? 'text-amber-500' : 'text-neutral-400'}" />
  <span>Scene</span>
</button>
