<script lang="ts">
  import type { ServerDocsChannel } from '#lib/domain/server-docs.js'
  import type { Lang } from '#lib/domain/site.js'
  import { versionNoticeText } from '#lib/features/reference/format.js'

  let { lang, channel }: { lang: Lang; channel: ServerDocsChannel } = $props()
  const message = $derived(versionNoticeText(lang, channel))
</script>

{#if message}<p class="version-notice" role="note">{message}</p>{/if}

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
