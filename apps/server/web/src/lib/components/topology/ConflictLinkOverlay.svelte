<script lang="ts">
  /**
   * A mark on a line the record and an observation put on different ports (`conflicting`): the
   * line is drawn as observed, and this small badge at its middle says the record disagrees. The
   * tooltip names both sets of ports.
   */
  import type { LinkOverlayContext } from '@shumoku/renderer'

  interface Props {
    context: LinkOverlayContext
    conflicting: boolean
  }

  let { context, conflicting }: Props = $props()

  /** The point halfway along the wire's polyline. */
  const middle = $derived.by(() => {
    const points = context.routePoints
    if (points.length === 0) return undefined
    const lengths = points.slice(1).map((p, i) => {
      const q = points[i] ?? p
      return Math.hypot(p.x - q.x, p.y - q.y)
    })
    let left = lengths.reduce((a, b) => a + b, 0) / 2
    for (const [i, length] of lengths.entries()) {
      const a = points[i]
      const b = points[i + 1]
      if (!a || !b) break
      if (left <= length) {
        const t = length === 0 ? 0 : left / length
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      }
      left -= length
    }
    return points[0]
  })
</script>

{#if conflicting && middle}
  <g class="conflict-mark" transform={`translate(${middle.x} ${middle.y})`} aria-hidden="true">
    <circle r="7" />
    <text y="0.5" text-anchor="middle" dominant-baseline="middle">!</text>
  </g>
{/if}

<style>
  .conflict-mark {
    pointer-events: none;
  }
  .conflict-mark circle {
    fill: var(--shumoku-status-warning);
  }
  .conflict-mark text {
    fill: #1f1300;
    font-size: 10px;
    font-weight: 700;
    font-family: ui-sans-serif, system-ui, sans-serif;
  }
</style>
