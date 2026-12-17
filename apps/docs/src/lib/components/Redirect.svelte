<script lang="ts">
  import { siteUrl } from '#lib/site.js'
  import SiteIdentity from './SiteIdentity.svelte'

  let { destination, title, label }: { destination: string; title: string; label: string } =
    $props()
</script>

<svelte:head>
  <SiteIdentity />
  <meta name="robots" content="noindex" />
  <meta http-equiv="refresh" content={`0;url=${destination}`} />
  <link rel="canonical" href={new URL(destination, siteUrl).href} />
  <title>{title}</title>
</svelte:head>

<a href={destination}>{label}</a>
