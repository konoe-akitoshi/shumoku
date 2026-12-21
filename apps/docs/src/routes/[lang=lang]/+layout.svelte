<script lang="ts">
  import { page } from '$app/state'
  import VersionNotice from '#lib/features/versioning/VersionNotice.svelte'
  import type { LayoutProps } from './$types'
  import DocsFooter from './DocsFooter.svelte'
  import DocsHead from './DocsHead.svelte'
  import DocsHeader from './DocsHeader.svelte'
  import DocsSidebar from './DocsSidebar.svelte'
  import PageActions from './PageActions.svelte'
  import '#lib/shared/styles/global.css'

  let { children }: LayoutProps = $props()

  // Every page here returns it from its `load`. It is missing only while a failed navigation
  // replaces this layout with the error page.
  const layout = $derived(page.data.layout)
</script>

{#if layout}
  <DocsHead {layout} />

  <a class="skip-link" href="#main-content">
    {layout.lang === 'ja' ? '本文へスキップ' : 'Skip to content'}
  </a>
  <DocsHeader
    lang={layout.lang}
    alternatePath={layout.alternatePath}
    serverVersion={layout.server?.routeVersion}
  />
  <div class="shell">
    <DocsSidebar
      lang={layout.lang}
      pathname={layout.pathname}
      activeSection={layout.activeSection}
      sections={layout.sections}
      items={layout.navigation}
      version={layout.versionPicker}
    />
    <main id="main-content" tabindex="-1">
      <PageActions
        lang={layout.lang}
        pathname={layout.canonicalPath}
        sourceUrl={layout.sourceUrl}
      />
      {#if layout.server}<VersionNotice lang={layout.lang} channel={layout.server.channel} />{/if}
      {@render children()}
    </main>
  </div>
  <DocsFooter lang={layout.lang} links={layout.policies} />
{/if}
