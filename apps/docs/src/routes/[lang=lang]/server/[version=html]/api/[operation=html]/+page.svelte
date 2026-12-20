<script lang="ts">
  import ServerApiOperation from '#lib/features/reference/server-api/ServerApiOperation.svelte'
  import DocsLayout from '#lib/shared/layout/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <ServerApiOperation
    lang={data.layout.lang}
    operation={data.operation}
    apiTitle={data.apiTitle}
    apiVersion={data.apiVersion}
  />
</DocsLayout>
