<script lang="ts" module>
  import type MiniSearch from 'minisearch'
  import {
    type Excerpt,
    INDEX_OPTIONS,
    type SearchDocument,
    SearchHit,
    SearchIndexPath,
  } from '#lib/features/search/search.ts'

  const PAGE_SIZE = 5
  const DEBOUNCE_MS = 300

  class SearchIndexStore {
    #indexes = new Map<string, Promise<MiniSearch<SearchDocument>>>()

    load(path: string): Promise<MiniSearch<SearchDocument>> {
      const existing = this.#indexes.get(path)
      if (existing) return existing

      const loading = this.#fetchAndParse(path)
      // The next search fetches a failed index again.
      loading.catch(() => this.#indexes.delete(path))
      this.#indexes.set(path, loading)

      return loading
    }

    async #fetchAndParse(path: string): Promise<MiniSearch<SearchDocument>> {
      const [{ default: Index }, response] = await Promise.all([import('minisearch'), fetch(path)])
      if (!response.ok) throw new Error(`${path}: ${response.status}`)

      return Index.loadJSON<SearchDocument>(await response.text(), INDEX_OPTIONS)
    }
  }
</script>

<script lang="ts">
  import { onMount } from 'svelte'
  import type { ServerVersion } from '#lib/domain/server-version.ts'
  import type { Lang } from '#lib/domain/site.ts'
  import Control from '#lib/shared/ui/Control.svelte'
  import Icon from '#lib/shared/ui/Icon.svelte'

  let { lang, serverVersion }: { lang: Lang; serverVersion?: ServerVersion | undefined } = $props()

  const indexStore = new SearchIndexStore()
  const ja = $derived(lang === 'ja')
  const label = $derived(ja ? '検索' : 'Search')
  const dev = import.meta.env.DEV
  let dialog: HTMLDialogElement | undefined = $state()
  let input: HTMLInputElement | undefined = $state()
  let shortcut = $state('⌘ K')
  let query = $state('')
  let searched = $state('')
  let hits: SearchHit[] = $state.raw([])
  let shown = $state(PAGE_SIZE)
  let searching = $state(false)
  let failed = $state(false)

  onMount(() => {
    if (!/Mac|iPhone|iPad/.test(navigator.platform)) shortcut = 'Ctrl K'
  })

  // Search once the visitor stops typing; a newer query drops the older one's answer.
  $effect(() => {
    const term = query.trim()
    const path = SearchIndexPath.forScope(lang, serverVersion)
    failed = false
    if (dev || !term) {
      hits = []
      searched = ''
      searching = false
      return
    }
    let stale = false
    searching = true
    const timer = setTimeout(async () => {
      try {
        const index = await indexStore.load(path)
        if (stale) return
        hits = index.search(term).map((result) => SearchHit.fromResult(result))
        shown = PAGE_SIZE
        searched = term
      } catch {
        if (stale) return
        failed = true
      }
      searching = false
    }, DEBOUNCE_MS)
    return () => {
      stale = true
      clearTimeout(timer)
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
    if (hits.length === 0)
      return ja ? `「${searched}」に一致するページはありません` : `No results for “${searched}”`
    return ja
      ? `「${searched}」の検索結果 ${hits.length}件`
      : `${hits.length} ${hits.length === 1 ? 'result' : 'results'} for “${searched}”`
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

<!-- The header narrows the trigger through `--search-width`. -->
<Control
  variant="outline"
  shape="compact"
  width="var(--search-width, 13rem)"
  aria-haspopup="dialog"
  aria-controls="search-dialog"
  aria-label={label}
  title={label}
  onclick={open}
>
  <Icon name="search" />
  <span>{label}</span><kbd aria-hidden="true">{shortcut}</kbd>
</Control>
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
      <Control variant="outline" aria-label={ja ? '検索を閉じる' : 'Close search'} onclick={close}>
        Esc
      </Control>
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
    {#snippet excerpt(parts: Excerpt)}
      <p>
        {#each parts as part, index (index)}{#if part.match}<mark>
              {part.text}
            </mark>{:else}{part.text}{/if}{/each}
      </p>
    {/snippet}
    {#if hits.length > 0}
      <ol class="results">
        {#each hits.slice(0, shown) as hit (hit.url)}
          <li>
            <a href={hit.url} onclick={close}>{hit.title}</a>
            {@render excerpt(hit.excerpt)}
            {#if hit.sections.length > 0}
              <ul>
                {#each hit.sections as section (section.url)}
                  <li>
                    <a href={section.url} onclick={close}>{section.title}</a>
                    {@render excerpt(section.excerpt)}
                  </li>
                {/each}
              </ul>
            {/if}
          </li>
        {/each}
      </ol>
      {#if shown < hits.length}
        <div class="more">
          <Control variant="outline" onclick={() => (shown += PAGE_SIZE)}>
            {ja ? 'さらに表示' : 'Load more results'}
          </Control>
        </div>
      {/if}
    {/if}
  </div>
</dialog>
<noscript>
  {ja ? '検索にはJavaScriptが必要です。' : 'Search requires JavaScript.'}
</noscript>

<style>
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
  .results p {
    overflow-wrap: anywhere;
  }
  .results mark {
    color: inherit;
    background: color-mix(in srgb, var(--accent) 22%, transparent);
    border-radius: 0.15rem;
  }
  .more {
    margin-top: 0.5rem;
  }
  @media (max-width: 760px) {
    dialog {
      margin-top: 4dvh;
      max-height: 90dvh;
    }
    .dialog-body {
      padding: 1rem;
    }
  }
</style>
