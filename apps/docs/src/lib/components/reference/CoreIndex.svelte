<script lang="ts">
  import type { PackageReferenceModel } from '#lib/docs-model.js'
  import type { Lang } from '#lib/site.js'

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
  const title = $derived(lang === 'en' ? 'TypeScript API' : 'TypeScript APIリファレンス')
  const description = $derived(
    lang === 'en'
      ? `${symbols.length} public functions generated from TypeScript and TSDoc.`
      : `TypeScriptとTSDocから生成した公開関数 ${symbols.length} 件です。`,
  )
</script>

<p class="eyebrow">{packageInfo.name} · {packageInfo.version}</p>
<h1>{title}</h1>
<p class="lead">{description}</p>
<div class="reference-list">
  {#each symbols as symbol (symbol.name)}
    <a class="card" href={`${basePath}/${symbol.name}`}>
      <strong><code>{symbol.name}</code></strong>
      <span>
        {symbol.summary || (lang === 'en' ? 'No summary.' : '英語の追加説明はありません。')}
      </span>
    </a>
  {/each}
</div>
