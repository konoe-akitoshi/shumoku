<script lang="ts">
  import type { Lang } from '#lib/site.js'
  import Icon from './ui/Icon.svelte'
  import './ui/control.css'

  let { lang }: { lang: Lang } = $props()
  const label = $derived(lang === 'ja' ? 'ダークモード' : 'Dark mode')
  let dark = $state(false)

  const read = () => {
    try {
      return localStorage.getItem('theme')
    } catch {
      return null
    }
  }

  $effect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    let preference = read()
    const sync = () => {
      dark = preference === 'dark' || (preference !== 'light' && media.matches)
      document.documentElement.dataset['theme'] = dark ? 'dark' : 'light'
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'theme' || event.key === null) {
        preference = event.newValue
        sync()
      }
    }
    sync()
    media.addEventListener('change', sync)
    window.addEventListener('storage', onStorage)
    return () => {
      media.removeEventListener('change', sync)
      window.removeEventListener('storage', onStorage)
    }
  })

  function toggle() {
    const next = document.documentElement.dataset['theme'] === 'dark' ? 'light' : 'dark'
    try {
      localStorage.setItem('theme', next)
    } catch {}
    dark = next === 'dark'
    document.documentElement.dataset['theme'] = next
  }
</script>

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
