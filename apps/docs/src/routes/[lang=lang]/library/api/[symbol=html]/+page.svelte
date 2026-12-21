<script lang="ts">
  import CoreSymbol from '#lib/features/reference/core/CoreSymbol.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<CoreSymbol
  lang={data.layout.lang}
  symbol={data.symbol}
  packageName={data.packageName}
  packageVersion={data.packageVersion}
/>
