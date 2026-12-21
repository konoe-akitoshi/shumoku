<script lang="ts">
  import CoreIndex from '#lib/features/reference/core/CoreIndex.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<CoreIndex
  lang={data.layout.lang}
  packageInfo={data.packageInfo}
  symbols={data.symbols}
  basePath={`/${data.layout.lang}/library/api`}
/>
