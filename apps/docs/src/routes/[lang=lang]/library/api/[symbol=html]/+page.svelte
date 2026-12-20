<script lang="ts">
  import DocsLayout from '#lib/components/DocsLayout.svelte'
  import Redirect from '#lib/components/Redirect.svelte'
  import CoreSymbol from '#lib/components/reference/CoreSymbol.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

{#if data.retired}
  <Redirect {...data.retired} />
{:else}
  <DocsLayout layout={data.layout}>
    <CoreSymbol
      lang={data.layout.lang}
      symbol={data.symbol}
      packageName={data.packageName}
      packageVersion={data.packageVersion}
    />
  </DocsLayout>
{/if}
