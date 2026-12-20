<script lang="ts">
  import DocsLayout from '#lib/components/DocsLayout.svelte'
  import PluginDetail from '#lib/components/reference/PluginDetail.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <PluginDetail lang={data.layout.lang} plugin={data.plugin} />
</DocsLayout>
