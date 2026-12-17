<script lang="ts">
  import type { Lang } from '#lib/site.js'
  import Icon from './ui/Icon.svelte'
  import './ui/control.css'

  interface PagefindUI {
    destroy(): void
    triggerFilters(filters: Record<string, string>): void
  }
  type PagefindUIConstructor = new (options: {
    element: string
    showSubResults: boolean
    showImages: boolean
  }) => PagefindUI

  let { lang, serverVersion }: { lang: Lang; serverVersion?: string } = $props()

  const label = $derived(lang === 'ja' ? '検索' : 'Search')
  const dev = import.meta.env.DEV
  let dialog: HTMLDialogElement | undefined = $state()
  let trigger: HTMLButtonElement | undefined = $state()
  let shortcut = $state('⌘ K')
  let statusHidden = $state(false)
  let failed = $state(false)
  let loading: Promise<void> | undefined
  let ui: PagefindUI | undefined
  let disposed = false

  const loadScript = (src: string) =>
    new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = src
      script.onload = () => resolve()
      script.onerror = reject
      document.head.append(script)
    })

  async function initialize() {
    if (dev) return
    const css = document.createElement('link')
    css.rel = 'stylesheet'
    css.href = '/pagefind/pagefind-ui.css'
    document.head.append(css)
    const global = window as unknown as { PagefindUI?: PagefindUIConstructor }
    if (!global.PagefindUI) await loadScript('/pagefind/pagefind-ui.js')
    const Constructor = global.PagefindUI
    if (disposed || !Constructor) return
    ui = new Constructor({ element: '#search', showSubResults: true, showImages: false })
    ui.triggerFilters(
      serverVersion ? { 'server-version': serverVersion } : { 'search-scope': 'default' },
    )
    statusHidden = true
  }

  async function open() {
    if (!dialog || dialog.open) return
    dialog.showModal()
    document.documentElement.classList.add('search-open')
    try {
      loading ??= initialize()
      await loading
      if (dialog.open) dialog.querySelector('input')?.focus()
    } catch {
      failed = true
    }
  }

  function onDialogClick(event: MouseEvent) {
    if (!dialog) return
    // Same-page hash links do not trigger a router swap.
    if (event.target instanceof Element && event.target.closest('a[href]')) {
      dialog.close()
      return
    }
    if (event.target !== dialog) return
    const bounds = dialog.getBoundingClientRect()
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      dialog.close()
  }

  function onClose() {
    document.documentElement.classList.remove('search-open')
    trigger?.focus()
  }

  $effect(() => {
    if (!/Mac|iPhone|iPad/.test(navigator.platform)) shortcut = 'Ctrl K'
    const onKeydown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (dialog?.open) dialog.close()
        else void open()
      }
    }
    document.addEventListener('keydown', onKeydown)
    return () => {
      disposed = true
      document.removeEventListener('keydown', onKeydown)
      ui?.destroy()
      document.documentElement.classList.remove('search-open')
    }
  })
</script>

<button
  bind:this={trigger}
  class="docs-control docs-control--outline docs-control--compact search-trigger"
  type="button"
  aria-haspopup="dialog"
  aria-controls="search-dialog"
  aria-label={label}
  title={label}
  onclick={open}
>
  <Icon name="search" />
  <span>{label}</span><kbd aria-hidden="true">{shortcut}</kbd>
</button>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  id="search-dialog"
  aria-labelledby="search-title"
  onclick={onDialogClick}
  onclose={onClose}
>
  <div class="dialog-heading">
    <div>
      <h2 id="search-title">{lang === 'ja' ? 'ドキュメントを検索' : 'Search documentation'}</h2>
      <p>
        {serverVersion
          ? `Server · ${serverVersion}`
          : lang === 'ja'
            ? '共通文書と現行公開版'
            : 'Shared docs and current release'}
      </p>
    </div>
    <button
      class="docs-control docs-control--outline"
      type="button"
      aria-label={lang === 'ja' ? '検索を閉じる' : 'Close search'}
      onclick={() => dialog?.close()}
    >
      Esc
    </button>
  </div>
  <div class="search" id="search"></div>
  <p id="search-status" role="status" hidden={statusHidden}>
    {failed
      ? lang === 'ja'
        ? '検索を読み込めませんでした。ページを再読み込みしてください。'
        : 'Search could not load. Please reload the page.'
      : dev
        ? lang === 'ja'
          ? '検索はビルド後のプレビューで利用できます。'
          : 'Search is available in the built preview.'
        : lang === 'ja'
          ? '検索を読み込み中…'
          : 'Loading search…'}
  </p>
</dialog>
<noscript>
  {lang === 'ja' ? '検索にはJavaScriptが必要です。' : 'Search requires JavaScript.'}
</noscript>

<style>
  .search-trigger {
    width: 13rem;
    justify-content: flex-start;
  }
  kbd {
    margin-left: auto;
    font-size: 0.7rem;
    font-family: inherit;
    border: 1px solid var(--line);
    border-radius: 0.2rem;
    padding: 0 0.25rem;
  }
  dialog {
    width: min(42rem, calc(100vw - 2rem));
    max-height: min(80dvh, 48rem);
    margin: 10dvh auto auto;
    padding: 1.5rem;
    border: 1px solid var(--line);
    border-radius: 0.8rem;
    color: var(--text);
    background: var(--panel);
    box-shadow: 0 1rem 4rem #0003;
  }
  dialog::backdrop {
    background: #10182870;
  }
  .dialog-heading {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1rem;
  }
  h2 {
    font-size: 1.05rem;
    margin: 0;
  }
  p {
    color: var(--muted);
    font-size: 0.8rem;
    margin: 0.3rem 0 0;
  }
  .search {
    --pagefind-ui-scale: 0.85;
    --pagefind-ui-primary: var(--accent);
    --pagefind-ui-text: var(--text);
    --pagefind-ui-background: var(--panel);
    --pagefind-ui-border: var(--line);
  }
  :global(#search .pagefind-ui__filter-panel) {
    display: none;
  }
  :global(html.search-open) {
    overflow: hidden;
  }
  @media (max-width: 760px) {
    .search-trigger {
      width: var(--docs-control-size);
      justify-content: center;
    }
    dialog {
      padding: 1rem;
      margin-top: 4dvh;
      max-height: 90dvh;
    }
  }
</style>
