<script lang="ts">
  import type { Lang } from '#lib/domain/site.js'

  let {
    lang,
    links,
  }: { lang: Lang; links: ReadonlyArray<{ readonly label: string; readonly href: string }> } =
    $props()
</script>

<footer class="docs-footer">
  <span>Shumoku · AGPL-3.0-only</span>
  <nav aria-label={lang === 'ja' ? 'プロジェクトポリシー' : 'Project policies'}>
    {#each links as link (link.href)}<a href={link.href}>{link.label}</a>{/each}
  </nav>
</footer>

<style>
  .docs-footer {
    max-width: 1180px;
    margin: auto;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 1rem;
    padding: 1.5rem;
    color: var(--muted);
    border-top: 1px solid var(--line);
    font-size: 0.75rem;
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
  }
  a {
    color: var(--muted);
  }
</style>
