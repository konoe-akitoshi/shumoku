<script lang="ts">
  import PluginDetail from '#lib/features/reference/plugins/PluginDetail.svelte'
  import DocsLayout from '#lib/shared/layout/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <PluginDetail lang={data.layout.lang} plugin={data.plugin} />
</DocsLayout>
