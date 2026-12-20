<script lang="ts">
  import CoreSymbol from '#lib/features/reference/core/CoreSymbol.svelte'
  import DocsLayout from '#lib/shared/layout/DocsLayout.svelte'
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
