<script lang="ts">
  import type { Lang } from '#lib/domain/site.js'
  import {
    groupOperationsByTag,
    serverApiIndexLabels,
  } from '#lib/features/reference/server-api/server-api.js'

  interface Operation {
    readonly id: string
    readonly method: string
    readonly path: string
    readonly summary: string
    readonly tags: readonly string[]
  }
  let {
    lang,
    api,
    operations,
    basePath,
  }: {
    lang: Lang
    api: { readonly title: string; readonly version: string }
    operations: readonly Operation[]
    basePath: string
  } = $props()
  const labels = $derived(serverApiIndexLabels(lang, operations.length))
  const groups = $derived(groupOperationsByTag(operations))
</script>

<p class="eyebrow">{api.title} · {api.version}</p>
<h1>{labels.title}</h1>
<p class="lead">{labels.description}</p>
{#each groups as [tag, items] (tag)}
  <section>
    <h2>{tag}</h2>
    <div class="reference-list">
      {#each items as operation (operation.id)}
        <a class="card" href={`${basePath}/${operation.id}`}>
          <strong><code>{operation.method} {operation.path}</code></strong>
          <span>{operation.summary}</span>
        </a>
      {/each}
    </div>
  </section>
{/each}
