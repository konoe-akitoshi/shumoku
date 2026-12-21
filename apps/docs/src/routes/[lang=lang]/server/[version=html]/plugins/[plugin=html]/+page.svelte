<script lang="ts">
  import PluginDetail from '#lib/features/reference/plugins/PluginDetail.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<PluginDetail lang={data.layout.lang} plugin={data.plugin} />
