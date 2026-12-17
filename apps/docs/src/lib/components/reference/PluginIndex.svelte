<script lang="ts">
  import type { Lang } from '#lib/site.js'

  let {
    lang,
    plugins,
    basePath,
  }: {
    lang: Lang
    plugins: Array<{ type: string; displayName: string; capabilities: string[] }>
    basePath: string
  } = $props()
  const title = $derived(lang === 'en' ? 'Plugin reference' : 'Pluginリファレンス')
  const description = $derived(
    lang === 'en'
      ? `${plugins.length} bundled data sources generated from their descriptors.`
      : `descriptorから生成した組み込みData Source ${plugins.length}件です。`,
  )
</script>

<p class="eyebrow">Data source plugins</p>
<h1>{title}</h1>
<p class="lead">{description}</p>
<div class="reference-list">
  {#each plugins as plugin (plugin.type)}
    <a class="card" href={`${basePath}/${plugin.type}`}>
      <strong>{plugin.displayName}</strong>
      <span>{plugin.capabilities.length > 0 ? plugin.capabilities.join(' · ') : 'manual'}</span>
    </a>
  {/each}
</div>
