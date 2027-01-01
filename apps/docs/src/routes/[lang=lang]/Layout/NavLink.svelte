<script lang="ts">
  let { href, label, pathname }: { href: string; label: string; pathname: string } = $props()
  const current = $derived(pathname.replace(/\/$/, '') === href.replace(/\/$/, ''))
</script>

<a {href} data-sveltekit-preload-code="viewport" aria-current={current ? 'page' : undefined}>
  {label}
</a>

<style>
  a {
    position: relative;
    display: block;
    padding: 0.5rem 0.75rem;
    border-radius: 0.4rem;
    font-size: 0.875rem;
    line-height: 1.5;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  a:hover {
    color: var(--text);
    background: color-mix(in srgb, var(--text) 5%, transparent);
  }
  a[aria-current] {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    font-weight: 650;
  }
  a[aria-current]::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0.6rem;
    bottom: 0.6rem;
    width: 3px;
    border-radius: 2px;
    background: var(--accent);
  }
  @media (pointer: coarse) {
    a {
      min-height: 44px;
    }
  }
</style>
