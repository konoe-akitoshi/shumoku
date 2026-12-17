<script lang="ts">
  import type { RepositoryDocument } from '#lib/server/docs.js'
  import type { Lang } from '#lib/site.js'

  let {
    lang,
    document,
    fallbackNote = 'document',
  }: { lang: Lang; document: RepositoryDocument; fallbackNote?: 'document' | 'english' } = $props()
</script>

<p class="eyebrow">{document.file}</p>
<h1>{document.title}</h1>
<p class="lead">{document.description}</p>
{#if document.fallback}
  <p class="language-note">
    {#if fallbackNote === 'english'}
      {lang === 'ja' ? '日本語版はまだありません。英語の原文を表示しています。' : ''}
    {:else}
      {lang === 'ja'
        ? 'この文書の日本語版はまだありません。原文を表示しています。'
        : 'This document is currently available in Japanese only.'}
    {/if}
  </p>
{/if}
<article class="markdown-body repository-document">{@html document.html}</article>
