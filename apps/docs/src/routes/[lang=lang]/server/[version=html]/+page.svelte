<script lang="ts">
  import DocsLayout from '#lib/components/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  const lang = $derived(data.layout.lang)
</script>

<DocsLayout layout={data.layout}>
  <p class="eyebrow">{data.eyebrow}</p>
  <h1>{data.title}</h1>
  <p class="lead">{data.description}</p>
  <article class="markdown-body repository-document">{@html data.html}</article>
  <h2>{lang === 'en' ? 'Documentation' : 'ドキュメント'}</h2>
  <div class="cards">
    <a class="card" href={`${data.base}/api`}>
      <strong>Server API</strong><br />OpenAPI · {data.apiCount}
    </a>
    <a class="card" href={`${data.base}/plugins`}>
      <strong>Plugins</strong><br />Descriptors · {data.pluginCount}
    </a>
  </div>
  <h2>{lang === 'en' ? 'Guides' : 'ガイド'}</h2>
  <div class="reference-list">
    {#each data.guides as guide (guide.slug)}
      <a class="card" href={`${data.base}/guides/${guide.slug}`}>
        <strong>{guide.title}</strong><span>{guide.description}</span>
      </a>
    {/each}
  </div>
</DocsLayout>
