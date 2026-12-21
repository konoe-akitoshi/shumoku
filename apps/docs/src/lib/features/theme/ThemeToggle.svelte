<script lang="ts">
  import { onMount } from 'svelte'
  import { MediaQuery } from 'svelte/reactivity'
  import type { Lang } from '#lib/domain/site.js'
  import Icon from '#lib/shared/ui/Icon.svelte'
  import '#lib/shared/ui/control.css'

  let { lang }: { lang: Lang } = $props()
  const label = $derived(lang === 'ja' ? 'ダークモード' : 'Dark mode')
  const systemDark = new MediaQuery('(prefers-color-scheme: dark)')
  // `localStorage` exists only in the browser: the choice is read once the page has mounted.
  let preference: string | null | undefined = $state()
  // False until mounted, as the server rendered it: hydration keeps the server's attributes.
  const dark = $derived(
    preference !== undefined &&
      (preference === 'dark' || (preference !== 'light' && systemDark.current)),
  )

  onMount(() => {
    try {
      preference = localStorage.getItem('theme')
    } catch {
      preference = null
    }
  })

  // The inline script in the root `+layout.svelte` sets the theme before the page paints; this keeps it
  // in step with the choice and the system setting.
  $effect(() => {
    if (preference !== undefined)
      document.documentElement.dataset['theme'] = dark ? 'dark' : 'light'
  })

  function onstorage(event: StorageEvent) {
    if (event.key === 'theme' || event.key === null) preference = event.newValue
  }

  function toggle() {
    preference = dark ? 'light' : 'dark'
    try {
      localStorage.setItem('theme', preference)
    } catch {}
  }
</script>

<svelte:window {onstorage} />

<button
  type="button"
  class="docs-control docs-control--icon"
  aria-label={label}
  title={label}
  aria-pressed={dark}
  onclick={toggle}
>
  <span class="sun"><Icon name="sun" /></span>
  <span class="moon"><Icon name="moon" /></span>
</button>

<style>
  span {
    display: flex;
  }
  .sun {
    display: none;
  }
  :global([data-theme='dark']) .sun {
    display: flex;
  }
  :global([data-theme='dark']) .moon {
    display: none;
  }
</style>
