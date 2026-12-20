<script lang="ts">
  import DocsLayout from '#lib/components/DocsLayout.svelte'
  import ServerApiIndex from '#lib/components/reference/ServerApiIndex.svelte'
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
