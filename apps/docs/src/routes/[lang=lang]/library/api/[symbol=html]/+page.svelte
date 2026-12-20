<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import CoreSymbol from '#lib/features/reference/core/CoreSymbol.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <CoreSymbol
    lang={data.layout.lang}
    symbol={data.symbol}
    packageName={data.packageName}
    packageVersion={data.packageVersion}
  />
</DocsLayout>
