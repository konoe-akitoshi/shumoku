<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  const labels = $derived(data.labels)
  const model = $derived(data.model)
</script>

<DocsLayout layout={data.layout}>
  <article class="api-reference">
    <div class="api-heading">
      <div>
        <p class="eyebrow">@shumoku/core · input model</p>
        <h1>YAML reference</h1>
      </div>
      <a href={model.source.url}>{labels.source}</a>
    </div>
    {#if labels.fallback}<p class="language-note">{labels.fallback}</p>{/if}
    <p class="lead">{labels.description}</p>

    {#each model.sections as section (section.title)}
      <section>
        <h2>{section.title}</h2>
        {#if section.description}<p>{section.description}</p>{/if}
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{labels.field}</th>
                <th>{labels.type}</th>
                <th>{labels.details}</th>
                <th>{labels.required}</th>
              </tr>
            </thead>
            <tbody>
              {#each section.fields as field (field.name)}
                <tr>
                  <td><code>{field.name}</code></td>
                  <td><code>{field.values?.join(' | ') ?? field.type}</code></td>
                  <td>{field.description || '—'}</td>
                  <td>{field.required ? labels.yes : labels.no}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>
    {/each}

    <h2>{labels.example}</h2>
    <pre><code>{model.example.contents}</code></pre>
    <p class="source-path"><code>{model.example.file}</code></p>
  </article>
</DocsLayout>
