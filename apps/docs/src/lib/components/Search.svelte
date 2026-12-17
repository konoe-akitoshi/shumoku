<script lang="ts" module>
  /** The part of Pagefind's browser API (`/pagefind/pagefind.js`) this search uses. */
  interface PagefindSubResult {
    title: string
    url: string
    excerpt: string
    locations: number[]
  }
  interface PagefindResultData {
    url: string
    excerpt: string
    meta: { title?: string; url?: string }
    sub_results?: PagefindSubResult[]
  }
  interface PagefindResult {
    id: string
    data(): Promise<PagefindResultData>
  }
  interface Pagefind {
    search(
      term: string,
      options: { filters: Record<string, string> },
    ): Promise<{ results: PagefindResult[] } | null>
  }
  interface PagefindModule {
    createInstance(options: { basePath: string }): Pagefind
  }

  // Pagefind reads `<html lang>` when an instance is made and searches that language's index.
  // A built file of the site, not a module of the bundle.
  const pagefindScript = '/pagefind/pagefind.js'
  const instances = new Map<string, Promise<Pagefind>>()
  function pagefind(lang: string): Promise<Pagefind> {
    const existing = instances.get(lang)
    if (existing) return existing
    const created = (import(/* @vite-ignore */ pagefindScript) as Promise<PagefindModule>)
      .then((module) => module.createInstance({ basePath: '/pagefind/' }))
      .catch((error: unknown) => {
        instances.delete(lang)
        throw error
      })
    instances.set(lang, created)
    return created
  }

  interface Hit {
    id: string
    title: string
    url: string
    excerpt: string
    sections: Array<{ title: string; url: string; excerpt: string }>
  }

  // As Pagefind's own UI: the three sections with the most matches, in page order, leaving out
  // the section that is the top of the page itself.
  function toHit(id: string, data: PagefindResultData): Hit {
    const url = data.meta.url ?? data.url
    const all = data.sub_results ?? []
    const sections = all[0]?.url === url ? all.slice(1) : all
    const top = new Set(
      [...sections]
        .sort((a, b) => b.locations.length - a.locations.length)
        .slice(0, 3)
        .map((section) => section.url),
    )
    return {
      id,
      title: data.meta.title ?? url,
      url,
      excerpt: data.excerpt,
      sections: sections
        .filter((section) => top.has(section.url))
        .map((section) => ({
          title: section.title,
          url: `${url}${new URL(section.url, 'http://x').hash}`,
          excerpt: section.excerpt,
        })),
    }
  }

  const pageSize = 5
  const debounceMs = 300
</script>

<script lang="ts">
  import { onMount } from 'svelte'
  import type { Lang } from '#lib/site.js'
  import Icon from './ui/Icon.svelte'
  import './ui/control.css'

  let { lang, serverVersion }: { lang: Lang; serverVersion?: string } = $props()

  const ja = $derived(lang === 'ja')
  const label = $derived(ja ? '検索' : 'Search')
  const dev = import.meta.env.DEV
  let dialog: HTMLDialogElement | undefined = $state()
  let input: HTMLInputElement | undefined = $state()
  let shortcut = $state('⌘ K')
  let query = $state('')
  let searched = $state('')
  let results: PagefindResult[] = $state.raw([])
  let shown = $state(pageSize)
  let hits: Hit[] = $state.raw([])
  let searching = $state(false)
  let failed = $state(false)

  onMount(() => {
    if (!/Mac|iPhone|iPad/.test(navigator.platform)) shortcut = 'Ctrl K'
  })

  // Search once the visitor stops typing; a newer query drops the older one's answer.
  $effect(() => {
    const term = query.trim()
    const filters: Record<string, string> = serverVersion
      ? { 'server-version': serverVersion }
      : { 'search-scope': 'default' }
    if (dev || !term) {
      results = []
      searched = ''
      searching = false
      return
    }
    let stale = false
    searching = true
    const timer = setTimeout(async () => {
      try {
        const search = await (await pagefind(lang)).search(term, { filters })
        if (stale) return
        results = search?.results ?? []
        shown = pageSize
        searched = term
      } catch {
        if (!stale) failed = true
      } finally {
        if (!stale) searching = false
      }
    }, debounceMs)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  })

  // Pagefind loads a result's text only when asked: the ones shown.
  $effect(() => {
    const page = results.slice(0, shown)
    let stale = false
    Promise.all(page.map(async (result) => toHit(result.id, await result.data()))).then(
      (loaded) => {
        if (!stale) hits = loaded
      },
      () => {
        if (!stale) failed = true
      },
    )
    return () => {
      stale = true
    }
  })

  const status = $derived.by(() => {
    if (failed)
      return ja
        ? '検索を読み込めませんでした。ページを再読み込みしてください。'
        : 'Search could not load. Please reload the page.'
    if (dev)
      return ja
        ? '検索はビルド後のプレビューで利用できます。'
        : 'Search is available in the built preview.'
    if (searching) return ja ? '検索中…' : 'Searching…'
    if (!searched) return ''
    if (results.length === 0)
      return ja ? `「${searched}」に一致するページはありません` : `No results for “${searched}”`
    return ja
      ? `「${searched}」の検索結果 ${results.length}件`
      : `${results.length} ${results.length === 1 ? 'result' : 'results'} for “${searched}”`
  })

  function open() {
    if (!dialog || dialog.open) return
    dialog.showModal()
    input?.focus()
  }

  function close() {
    dialog?.close()
  }

  function onkeydown(event: KeyboardEvent) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      if (dialog?.open) close()
      else open()
    }
  }
</script>

<svelte:document {onkeydown} />

<button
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
<!-- The dialog's own box is all padding-free content: a click that lands on the dialog itself
     is a click on the backdrop. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  id="search-dialog"
  aria-labelledby="search-title"
  onclick={(event) => {
    if (event.target === dialog) close()
  }}
>
  <div class="dialog-body">
    <div class="dialog-heading">
      <div>
        <h2 id="search-title">{ja ? 'ドキュメントを検索' : 'Search documentation'}</h2>
        <p>
          {serverVersion
            ? `Server · ${serverVersion}`
            : ja
              ? '共通文書と現行公開版'
              : 'Shared docs and current release'}
        </p>
      </div>
      <button
        class="docs-control docs-control--outline"
        type="button"
        aria-label={ja ? '検索を閉じる' : 'Close search'}
        onclick={close}
      >
        Esc
      </button>
    </div>
    <input
      bind:this={input}
      bind:value={query}
      class="search-input"
      type="text"
      role="searchbox"
      enterkeyhint="search"
      aria-label={label}
      placeholder={label}
      autocomplete="off"
      spellcheck="false"
    />
    <p class="status" role="status">{status}</p>
    {#if hits.length > 0}
      <ol class="results">
        {#each hits as hit (hit.id)}
          <li>
            <a href={hit.url} onclick={close}>{hit.title}</a>
            <!-- Pagefind's excerpts are the indexed text escaped, with the matches in `<mark>`. -->
            <p>{@html hit.excerpt}</p>
            {#if hit.sections.length > 0}
              <ul>
                {#each hit.sections as section (section.url)}
                  <li>
                    <a href={section.url} onclick={close}>{section.title}</a>
                    <p>{@html section.excerpt}</p>
                  </li>
                {/each}
              </ul>
            {/if}
          </li>
        {/each}
      </ol>
      {#if shown < results.length}
        <button
          class="docs-control docs-control--outline more"
          type="button"
          onclick={() => (shown += pageSize)}
        >
          {ja ? 'さらに表示' : 'Load more results'}
        </button>
      {/if}
    {/if}
  </div>
</dialog>
<noscript>
  {ja ? '検索にはJavaScriptが必要です。' : 'Search requires JavaScript.'}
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
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 0.8rem;
    color: var(--text);
    background: var(--panel);
    box-shadow: 0 1rem 4rem #0003;
  }
  dialog::backdrop {
    background: #10182870;
  }
  :global(html:has(#search-dialog[open])) {
    overflow: hidden;
  }
  .dialog-body {
    padding: 1.5rem;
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
  .search-input {
    box-sizing: border-box;
    width: 100%;
    padding: 0.65rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    font: inherit;
    color: var(--text);
    background: var(--panel);
  }
  .status:empty {
    display: none;
  }
  .results,
  .results ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .results > li {
    padding: 1rem 0;
    border-top: 1px solid var(--line);
  }
  .results > li:first-child {
    margin-top: 1rem;
  }
  .results a {
    font-weight: 650;
  }
  .results ul {
    margin-top: 0.5rem;
    padding-left: 1rem;
    border-left: 2px solid var(--line);
  }
  .results ul li + li {
    margin-top: 0.5rem;
  }
  .results ul a {
    font-size: 0.9rem;
  }
  .results :global(mark) {
    color: inherit;
    background: color-mix(in srgb, var(--accent) 22%, transparent);
    border-radius: 0.15rem;
  }
  .more {
    margin-top: 0.5rem;
  }
  @media (max-width: 760px) {
    .search-trigger {
      width: var(--docs-control-size);
      justify-content: center;
    }
    dialog {
      margin-top: 4dvh;
      max-height: 90dvh;
    }
    .dialog-body {
      padding: 1rem;
    }
  }
</style>
