<script lang="ts">
  import ServerApiIndex from '#lib/features/reference/server-api/ServerApiIndex.svelte'
  import DocsLayout from '#lib/shared/layout/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <ServerApiIndex
    lang={data.layout.lang}
    api={data.api}
    operations={data.operations}
    basePath={data.basePath}
  />
</DocsLayout>
