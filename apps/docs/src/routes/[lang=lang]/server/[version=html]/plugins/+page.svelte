<script lang="ts">
  import PluginIndex from '#lib/features/reference/plugins/PluginIndex.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<PluginIndex lang={data.layout.lang} plugins={data.plugins} basePath={data.basePath} />
