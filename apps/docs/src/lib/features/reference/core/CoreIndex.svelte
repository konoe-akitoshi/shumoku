<script lang="ts">
  import type { PackageReferenceModel } from '#lib/domain/reference.ts'
  import type { Lang } from '#lib/domain/site.ts'
  import { coreIndexLabels } from '#lib/features/reference/core/core.ts'

  let {
    lang,
    packageInfo,
    symbols,
    basePath,
  }: {
    lang: Lang
    packageInfo: PackageReferenceModel['package']
    symbols: Array<{ name: string; summary: string }>
    basePath: string
  } = $props()
  const labels = $derived(coreIndexLabels(lang, symbols.length))
</script>

<p class="eyebrow">{packageInfo.name} · {packageInfo.version}</p>
<h1>{labels.title}</h1>
<p class="lead">{labels.description}</p>
<div class="reference-list">
  {#each symbols as symbol (symbol.name)}
    <a class="card" href={`${basePath}/${symbol.name}`}>
      <strong><code>{symbol.name}</code></strong>
      <span>
        {symbol.summary || labels.noSummary}
      </span>
    </a>
  {/each}
</div>
