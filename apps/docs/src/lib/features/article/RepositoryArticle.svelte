<script lang="ts">
  import type { Lang } from '#lib/domain/site.ts'
  import { fallbackNoteText } from '#lib/features/reference/format.ts'
  import type { RepositoryDocument } from '#lib/server/docs.ts'

  let {
    lang,
    document,
    fallbackNote = 'document',
  }: { lang: Lang; document: RepositoryDocument; fallbackNote?: 'document' | 'english' } = $props()
  const note = $derived(document.fallback ? fallbackNoteText(lang, fallbackNote) : undefined)
</script>

<p class="eyebrow">{document.file}</p>
<h1>{document.title}</h1>
<p class="lead">{document.description}</p>
{#if note}
  <p class="language-note">{note}</p>
{/if}
<article class="markdown-body repository-document">{@html document.html}</article>
