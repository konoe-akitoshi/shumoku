<script lang="ts">
  import { goto } from '$app/navigation'
  import { page } from '$app/state'
  import { onMount } from 'svelte'
  import SiteIdentity from '#lib/components/SiteIdentity.svelte'
  import { preferredLanguage } from '#lib/site-i18n.js'
  import { siteName } from '#lib/site.js'

  // Static-only previews/fail-open fallback. Production negotiates before HTML is served.
  onMount(() => {
    const locale = preferredLanguage(navigator.languages.join(','), document.cookie)
    void goto(`/${locale}${page.url.search}${page.url.hash}`, { replaceState: true })
  })
</script>

<svelte:head>
  <SiteIdentity />
  <meta name="robots" content="noindex" />
  <title>{siteName}</title>
</svelte:head>

<p><a href="/en" lang="en">English</a> · <a href="/ja" lang="ja">日本語</a></p>
