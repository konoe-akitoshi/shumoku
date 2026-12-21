<script lang="ts">
  import type { ApiOperation } from '#lib/domain/reference.js'
  import type { Lang } from '#lib/domain/site.js'
  import { serverApiOperationLabels } from '#lib/features/reference/server-api/server-api.js'

  let {
    lang,
    operation,
    apiTitle,
    apiVersion,
  }: { lang: Lang; operation: ApiOperation; apiTitle: string; apiVersion: string } = $props()
  const labels = $derived(serverApiOperationLabels(lang))
</script>

<article class="api-reference">
  <div class="api-heading">
    <div>
      <p class="eyebrow">{apiTitle} · {apiVersion} · {operation.tags.join(', ')}</p>
      <h1>{operation.summary}</h1>
    </div>
    <a href={operation.source.url}>{labels.source}</a>
  </div>
  {#if labels.fallback}<p class="language-note">{labels.fallback}</p>{/if}
  <pre class="signature"><code>{operation.method} {operation.path}</code></pre>

  <h2>{labels.authentication}</h2>
  <p>{operation.authentication.length > 0 ? operation.authentication.join(' / ') : labels.none}</p>

  {#if operation.requestBody}
    <h2>{labels.request}</h2>
    <p>
      <code>{operation.requestBody.schema}</code>
      {' · '}{operation.requestBody.contentTypes.join(', ')}
      {operation.requestBody.required ? ` · ${labels.required}` : ''}
    </p>
  {/if}

  <h2>{labels.responses}</h2>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>{labels.status}</th>
          <th>{labels.description}</th>
          <th>{labels.schema}</th>
        </tr>
      </thead>
      <tbody>
        {#each operation.responses as response (response.status)}
          <tr>
            <td><code>{response.status}</code></td>
            <td>{response.description}</td>
            <td><code>{response.schema ?? '—'}</code></td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <p class="source-path">
    <a href={operation.source.url}><code>{operation.source.file}</code></a>
  </p>
</article>
