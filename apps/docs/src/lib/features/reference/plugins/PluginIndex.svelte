<script lang="ts">
  import type { Lang } from '#lib/domain/site.js'
  import { pluginIndexLabels } from '#lib/features/reference/plugins/plugins.js'

  let {
    lang,
    plugins,
    basePath,
  }: {
    lang: Lang
    plugins: ReadonlyArray<{
      readonly type: string
      readonly displayName: string
      readonly capabilities: readonly string[]
    }>
    basePath: string
  } = $props()
  const labels = $derived(pluginIndexLabels(lang, plugins.length))
</script>

<p class="eyebrow">Data source plugins</p>
<h1>{labels.title}</h1>
<p class="lead">{labels.description}</p>
<div class="reference-list">
  {#each plugins as plugin (plugin.type)}
    <a class="card" href={`${basePath}/${plugin.type}`}>
      <strong>{plugin.displayName}</strong>
      <span>{plugin.capabilities.length > 0 ? plugin.capabilities.join(' · ') : 'manual'}</span>
    </a>
  {/each}
</div>
