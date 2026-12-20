<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import { fallbackNoteText } from '#lib/features/reference/format.js'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  const lang = $derived(data.layout.lang)
  const labels = $derived(data.labels)
  const fallbackNote = $derived(data.fallback ? fallbackNoteText(lang, 'english') : undefined)
</script>

<DocsLayout layout={data.layout}>
  <p class="eyebrow">@shumoku packages</p>
  <h1>{labels.title}</h1>
  <p class="lead">{labels.description}</p>
  {#if fallbackNote}
    <p class="language-note">{fallbackNote}</p>
  {/if}
  <article class="markdown-body repository-document">{@html data.html}</article>
  <h2>{labels.reference}</h2>
  <div class="cards">
    <a class="card" href={`/${lang}/library/yaml`}>
      <strong>{labels.yaml}</strong><br />{labels.yamlDescription}
    </a>
    <a class="card" href={`/${lang}/library/api`}>
      <strong>{labels.api}</strong><br />{labels.apiDescription}
    </a>
  </div>
</DocsLayout>
