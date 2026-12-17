<script lang="ts">
  import DocsLayout from '#lib/components/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  const lang = $derived(data.layout.lang)
  const labels = $derived(data.labels)
</script>

<DocsLayout layout={data.layout}>
  <p class="eyebrow">@shumoku packages</p>
  <h1>{labels.title}</h1>
  <p class="lead">{labels.description}</p>
  {#if data.fallback}
    <p class="language-note">
      {lang === 'ja' ? '日本語版はまだありません。英語の原文を表示しています。' : ''}
    </p>
  {/if}
  <article class="markdown-body repository-document">{@html data.html}</article>
  <h2>{lang === 'en' ? 'Reference' : 'リファレンス'}</h2>
  <div class="cards">
    <a class="card" href={`/${lang}/library/yaml`}>
      <strong>{labels.yaml}</strong><br />{labels.yamlDescription}
    </a>
    <a class="card" href={`/${lang}/library/api`}>
      <strong>{labels.api}</strong><br />{labels.apiDescription}
    </a>
  </div>
</DocsLayout>
