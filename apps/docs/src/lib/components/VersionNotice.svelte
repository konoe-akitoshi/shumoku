<script lang="ts">
  import type { Lang } from '#lib/site.js'

  let { lang, channel }: { lang: Lang; channel: 'stable' | 'beta' | 'development' } = $props()
  const message = $derived(
    channel === 'beta'
      ? lang === 'ja'
        ? 'このドキュメントはServerのプレリリース版を対象としています。'
        : 'This documentation describes a prerelease Server build.'
      : lang === 'ja'
        ? 'このドキュメントは開発中のServerを対象としています。'
        : 'This documentation describes the Server currently in development.',
  )
</script>

{#if channel !== 'stable'}<p class="version-notice" role="note">{message}</p>{/if}

<style>
  .version-notice {
    margin: 0 0 1.75rem;
    padding: 0.6rem 0.9rem;
    border-left: 2px solid #bd8e30;
    background: color-mix(in srgb, #bd8e30 7%, var(--panel));
    color: var(--muted);
    font-size: 0.85rem;
  }
</style>
