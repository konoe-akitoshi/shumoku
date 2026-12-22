<!-- Docs counterpart of the Server UI kit's outline/ghost and text/icon variants.
     Docs uses 44px touch targets; the Server button's desktop default is 36px. -->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { HTMLAnchorAttributes, HTMLAttributes, HTMLButtonAttributes } from 'svelte/elements'

  type Look = {
    variant?: 'ghost' | 'outline'
    /** `compact` shows only the icon, the first child, on narrow screens. */
    shape?: 'text' | 'icon' | 'compact'
    /** The width on wide screens; `icon` and narrow `compact` controls are square. */
    width?: string
    children: Snippet
  }
  type Element =
    | ({ element?: 'button' } & Omit<HTMLButtonAttributes, 'class'>)
    | ({ element: 'a' } & Omit<HTMLAnchorAttributes, 'class'>)
    | ({ element: 'summary' } & Omit<HTMLAttributes<HTMLElement>, 'class'>)

  let {
    element = 'button',
    variant = 'ghost',
    shape = 'text',
    width,
    children,
    ...attributes
  }: Look & Element = $props()
</script>

<svelte:element
  this={element}
  type={element === 'button' ? 'button' : undefined}
  {...attributes}
  class={['control', variant, shape]}
  style:--control-width={width}
>
  {@render children()}
</svelte:element>

<style>
  .control {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    gap: 0.5rem;
    width: var(--control-width, auto);
    min-width: var(--docs-control-size);
    min-height: var(--docs-control-size);
    padding: 0.5rem 0.75rem;
    border: 1px solid transparent;
    border-radius: 0.375rem;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 500;
    line-height: 1.5rem;
    white-space: nowrap;
    text-decoration: none;
    cursor: pointer;
    list-style: none;
  }
  .control::-webkit-details-marker {
    display: none;
  }
  .control > :global(svg) {
    flex-shrink: 0;
    pointer-events: none;
  }
  .control:hover {
    background: var(--bg);
    color: var(--text);
  }
  .control:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .outline {
    border-color: var(--line);
    background: var(--bg);
  }
  .icon {
    width: var(--docs-control-size);
    padding: 0;
  }
  @media (max-width: 760px) {
    .compact {
      width: var(--docs-control-size);
      padding: 0;
    }
    .compact.outline {
      border-color: transparent;
      background: transparent;
    }
    .compact:hover {
      background: var(--bg);
    }
    .compact > :global(:not(:first-child)) {
      display: none;
    }
  }
</style>
