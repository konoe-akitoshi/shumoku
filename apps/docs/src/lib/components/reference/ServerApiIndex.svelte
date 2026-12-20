<script lang="ts">
  import { groupOperationsByTag, serverApiIndexLabels } from '#lib/reference/server-api.js'
  import type { Lang } from '#lib/site.js'

  interface Operation {
    id: string
    method: string
    path: string
    summary: string
    tags: string[]
  }
  let {
    lang,
    api,
    operations,
    basePath,
  }: {
    lang: Lang
    api: { title: string; version: string }
    operations: Operation[]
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
