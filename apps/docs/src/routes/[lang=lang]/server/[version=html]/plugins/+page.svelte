<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import PluginIndex from '#lib/features/reference/plugins/PluginIndex.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <PluginIndex lang={data.layout.lang} plugins={data.plugins} basePath={data.basePath} />
</DocsLayout>
