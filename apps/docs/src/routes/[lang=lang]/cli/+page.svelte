<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import { fallbackNoteText } from '#lib/features/reference/format.js'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  const lang = $derived(data.layout.lang)
  const fallbackNote = $derived(data.fallback ? fallbackNoteText(lang, 'english') : undefined)
</script>

<DocsLayout layout={data.layout}>
  <p class="eyebrow">{data.packageInfo.name} · {data.packageInfo.version}</p>
  <h1>{data.title}</h1>
  <p class="lead">{data.description}</p>
  {#if fallbackNote}
    <p class="language-note">{fallbackNote}</p>
  {/if}
  <article class="markdown-body repository-document">{@html data.html}</article>
  <h2>{data.commandReference}</h2>
  <div class="reference-list">
    {#each data.commands as command (command.name)}
      <a class="card" href={`/${lang}/cli/commands/${command.name}`}>
        <strong><code>{command.usage}</code></strong>
        <span>{command.summary}</span>
      </a>
    {/each}
  </div>
</DocsLayout>
