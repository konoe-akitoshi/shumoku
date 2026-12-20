<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import ServerApiIndex from '#lib/features/reference/server-api/ServerApiIndex.svelte'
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
