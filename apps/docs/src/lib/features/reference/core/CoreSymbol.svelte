<script lang="ts">
  import type { ReferenceSymbol } from '#lib/domain/reference.js'
  import type { Lang } from '#lib/domain/site.js'
  import { coreSymbolLabels } from '#lib/features/reference/core/core.js'

  let {
    lang,
    symbol,
    packageName,
    packageVersion,
  }: { lang: Lang; symbol: ReferenceSymbol; packageName: string; packageVersion: string } = $props()
  const labels = $derived(coreSymbolLabels(lang))
</script>

<article class="api-reference">
  <div class="api-heading">
    <div>
      <p class="eyebrow">{packageName} · {packageVersion} · {symbol.kind}</p>
      <h1>{symbol.name}</h1>
    </div>
    <a href={symbol.source.url}>{labels.source}</a>
  </div>
  {#if labels.fallback}<p class="language-note">{labels.fallback}</p>{/if}
  <p class="lead">{symbol.summary}</p>
  <pre class="signature"><code>{symbol.signature}</code></pre>

  <h2>{labels.parameters}</h2>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>{labels.parameter}</th>
          <th>{labels.type}</th>
          <th>{labels.description}</th>
          <th>{labels.defaultValue}</th>
        </tr>
      </thead>
      <tbody>
        {#each symbol.parameters as parameter (parameter.name)}
          <tr>
            <td><code>{parameter.name}</code></td>
            <td><code>{parameter.type}</code></td>
            <td>{parameter.description || labels.noDescription}</td>
            <td><code>{parameter.defaultValue ?? '—'}</code></td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <h2>{labels.returns}</h2>
  <pre><code>{symbol.returns}</code></pre>

  <p class="source-path">
    <a href={symbol.source.url}><code>{symbol.source.file}:{symbol.source.line}</code></a>
  </p>
</article>
