<script lang="ts">
  import PluginIndex from '#lib/features/reference/plugins/PluginIndex.svelte'
  import DocsLayout from '#lib/shared/layout/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <PluginIndex lang={data.layout.lang} plugins={data.plugins} basePath={data.basePath} />
</DocsLayout>
