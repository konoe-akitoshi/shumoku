<script lang="ts">
  import { siteName } from '#lib/domain/site.js'
  import SiteIdentity from '#lib/features/docs-shell/SiteIdentity.svelte'
</script>

<svelte:head>
  <SiteIdentity />
  <meta name="robots" content="noindex" />
  <title>Page not found · {siteName}</title>
</svelte:head>

<div class="not-found">
  <h1>Page not found</h1>
  <p lang="ja">ページが見つかりません。</p>
  <p>
    <a href="/en" lang="en">Docs in English</a>
    · <a href="/ja" lang="ja">日本語のドキュメント</a>
  </p>
</div>

<style>
  :global(body) {
    margin: 0;
  }
  .not-found {
    min-height: 100vh;
    display: grid;
    place-content: center;
    gap: 0.5rem;
    padding: 2rem;
    font-family: system-ui, sans-serif;
    color-scheme: light dark;
    text-align: center;
  }
  h1 {
    margin: 0;
    font-size: 1.5rem;
  }
  p {
    margin: 0;
  }
</style>
