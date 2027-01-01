<script lang="ts">
  import ServerApiIndex from '#lib/features/reference/server-api/ServerApiIndex.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<ServerApiIndex
  lang={data.layout.lang}
  api={data.api}
  operations={data.operations}
  basePath={data.basePath}
/>
