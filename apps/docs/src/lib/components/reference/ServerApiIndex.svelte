<script lang="ts">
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
  const title = $derived(lang === 'en' ? 'Server API' : 'Server APIリファレンス')
  const description = $derived(
    lang === 'en'
      ? `${operations.length} operations generated from the OpenAPI contract.`
      : `OpenAPI契約から生成した ${operations.length} 件の操作です。`,
  )
  const groups = $derived([...Map.groupBy(operations, (operation) => operation.tags[0] ?? 'Other')])
</script>

<p class="eyebrow">{api.title} · {api.version}</p>
<h1>{title}</h1>
<p class="lead">{description}</p>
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
