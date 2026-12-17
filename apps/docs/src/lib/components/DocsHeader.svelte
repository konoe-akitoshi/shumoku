<script lang="ts">
  import { rememberLanguage } from '#lib/site-i18n.js'
  import type { Lang } from '#lib/site.js'
  import DocsBrand from './DocsBrand.svelte'
  import Search from './Search.svelte'
  import ThemeToggle from './ThemeToggle.svelte'
  import Icon from './ui/Icon.svelte'
  import './ui/control.css'

  let {
    lang,
    alternatePath,
    serverVersion,
  }: { lang: Lang; alternatePath: string; serverVersion?: string } = $props()

  const alternate = $derived(lang === 'ja' ? 'en' : 'ja')
  const languageLabel = $derived(lang === 'ja' ? 'Switch to English' : '日本語に切り替え')
  const navigationLabel = $derived(lang === 'ja' ? 'プロジェクトリンク' : 'Project links')
  const menuLabel = $derived(lang === 'ja' ? 'サイトメニュー' : 'Site menu')
  const projectLinks = $derived([
    {
      label: lang === 'ja' ? '公式サイト' : 'Website',
      href: `https://www.shumoku.dev/${lang}`,
      icon: 'external',
    },
    { label: 'GitHub', href: 'https://github.com/konoe-akitoshi/shumoku', icon: 'github' },
  ] as const)

  let menuOpen = $state(false)
  let menu: HTMLDetailsElement | undefined = $state()
  let menuSummary: HTMLElement | undefined = $state()

  function onclick(event: MouseEvent) {
    if (!menuOpen || !(event.target instanceof Node)) return
    if (
      !menu?.contains(event.target) ||
      (event.target instanceof Element && event.target.closest('a'))
    )
      menuOpen = false
  }
  function onkeydown(event: KeyboardEvent) {
    if (!menuOpen || event.key !== 'Escape') return
    const focused = menu?.contains(document.activeElement)
    menuOpen = false
    if (focused) menuSummary?.focus()
  }
</script>

<svelte:document {onclick} {onkeydown} />

<header class="docs-header">
  <div class="header-inner">
    <DocsBrand {lang} />
    <div class="header-actions">
      <Search {lang} {serverVersion} />
      <nav class="project-links" aria-label={navigationLabel}>
        {#each projectLinks as link (link.href)}
          <a
            class={['docs-control', { 'docs-control--icon': link.icon === 'github' }]}
            href={link.href}
            aria-label={link.label === 'GitHub' ? 'Shumoku on GitHub' : undefined}
            title={link.label}
          >
            {#if link.icon === 'github'}
              <Icon name={link.icon} />
            {:else}
              {link.label}<Icon name="external" size={14} />
            {/if}
          </a>
        {/each}
      </nav>
      <div class="preferences">
        <a
          class="docs-control docs-control--compact language"
          onclick={() => rememberLanguage(alternate)}
          href={alternatePath}
          lang={alternate}
          aria-label={languageLabel}
          title={languageLabel}
        >
          <Icon name="languages" /><span>{alternate === 'en' ? 'EN' : '日本語'}</span>
        </a>
        <ThemeToggle {lang} />
      </div>
      <details class="project-menu" bind:this={menu} bind:open={menuOpen}>
        <summary
          bind:this={menuSummary}
          class="docs-control docs-control--icon"
          aria-label={menuLabel}
          title={menuLabel}
        >
          <Icon name="menu" />
        </summary>
        <nav aria-label={menuLabel}>
          {#each projectLinks as link (link.href)}
            <a href={link.href}><Icon name={link.icon} />{link.label}</a>
          {/each}
        </nav>
      </details>
    </div>
  </div>
</header>

<style>
  .docs-header {
    position: sticky;
    top: 0;
    z-index: 40;
    border-bottom: 1px solid var(--line);
    background: var(--panel);
  }
  .header-inner {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--docs-gap);
    max-width: var(--docs-width);
    min-height: 4.5rem;
    padding: 0 var(--docs-margin);
    margin: auto;
  }
  .header-actions,
  .preferences,
  .project-links {
    display: flex;
    align-items: center;
    gap: var(--docs-space);
  }
  .header-actions {
    min-width: 0;
    gap: calc(2 * var(--docs-space));
  }
  .project-links {
    margin-left: auto;
  }
  .preferences {
    border-left: 1px solid var(--line);
    padding-left: calc(2 * var(--docs-space));
  }
  .project-menu {
    display: none;
    position: relative;
  }
  summary {
    cursor: pointer;
    list-style: none;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  .project-menu nav {
    position: absolute;
    right: 0;
    top: calc(100% + 0.5rem);
    min-width: 10rem;
    padding: var(--docs-space);
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--panel);
    box-shadow: 0 0.6rem 1.5rem #0002;
  }
  .project-menu nav a {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: var(--docs-control-size);
    padding-inline: 0.75rem;
    color: var(--text);
    border-radius: 0.3rem;
    font-size: 0.875rem;
  }
  .project-menu nav a:hover {
    background: var(--bg);
  }
  @media (max-width: 760px) {
    .header-inner {
      grid-template-columns: auto minmax(0, 1fr);
      min-height: 4rem;
      gap: 0.5rem;
    }
    .header-actions {
      gap: 0;
      justify-content: end;
    }
    .project-links {
      display: none;
    }
    .preferences {
      border: 0;
      padding: 0;
      gap: 0;
    }
    .project-menu {
      display: block;
    }
  }
  @media (min-width: 761px) and (max-width: 900px) {
    .header-actions :global(.search-trigger) {
      width: 10rem;
    }
  }
</style>
