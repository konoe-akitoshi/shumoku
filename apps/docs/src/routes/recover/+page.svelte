<script lang="ts">
  import SiteIdentity from '#lib/features/docs-shell/SiteIdentity.svelte'
</script>

<svelte:head>
  <SiteIdentity />
  <meta name="robots" content="noindex" />
  <title>Docs キャッシュの復旧 / Cache recovery</title>
</svelte:head>

<h1>Docs キャッシュの復旧 / Cache recovery</h1>
<p>
  このページは、対応ブラウザにDocsの古いキャッシュの削除を要求します。Cookieや保存データは削除しません。
</p>
<p>This page requests clearing this Docs origin’s HTTP cache only, not cookies or storage.</p>
<p><a href="/ja">日本語のDocsへ</a> · <a href="/en">English docs</a></p>
<p>まだ転送エラーが出る場合は、ブラウザのキャッシュを削除して再度開いてください。</p>
<p>If redirect errors persist, clear your browser’s cached files and try again.</p>
