<script lang="ts">
  import { goto } from '$app/navigation'
  import { page } from '$app/state'
  import { onMount } from 'svelte'
  import { siteName } from '#lib/domain/site.js'
  import SiteIdentity from '#lib/features/docs-shell/SiteIdentity.svelte'
  import { preferredLanguage } from '#lib/features/i18n/i18n.js'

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
