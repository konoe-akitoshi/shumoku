<script lang="ts">
  import DocsLayout from '#lib/components/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  const lang = $derived(data.layout.lang)
</script>

<DocsLayout layout={data.layout}>
  <p class="eyebrow">{data.packageInfo.name} · {data.packageInfo.version}</p>
  <h1>{data.title}</h1>
  <p class="lead">{data.description}</p>
  {#if data.fallback}
    <p class="language-note">
      {lang === 'ja' ? '日本語版はまだありません。英語の原文を表示しています。' : ''}
    </p>
  {/if}
  <article class="markdown-body repository-document">{@html data.html}</article>
  <h2>{lang === 'en' ? 'Command reference' : 'コマンドリファレンス'}</h2>
  <div class="reference-list">
    {#each data.commands as command (command.name)}
      <a class="card" href={`/${lang}/cli/commands/${command.name}`}>
        <strong><code>{command.usage}</code></strong>
        <span>{command.summary}</span>
      </a>
    {/each}
  </div>
</DocsLayout>
