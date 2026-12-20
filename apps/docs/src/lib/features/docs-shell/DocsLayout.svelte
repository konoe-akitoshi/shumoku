<script lang="ts">
  import type { WebPage, WithContext } from 'schema-dts'
  import type { Snippet } from 'svelte'
  import { siteName, siteUrl } from '#lib/domain/site.js'
  import VersionNotice from '#lib/features/server-versions/VersionNotice.svelte'
  import type { DocsLayoutData } from '#lib/server/layout.js'
  import DocsFooter from './DocsFooter.svelte'
  import DocsHeader from './DocsHeader.svelte'
  import DocsSidebar from './DocsSidebar.svelte'
  import PageActions from './PageActions.svelte'
  import SiteIdentity from './SiteIdentity.svelte'
  import '#lib/shared/styles/global.css'

  let { layout, children }: { layout: DocsLayoutData; children: Snippet } = $props()

  const lang = $derived(layout.lang)
  // The server writes `<html lang>`; a navigation in the client router has to change it.
  $effect(() => {
    document.documentElement.lang = lang
  })
  const ld: WithContext<WebPage> = $derived({
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': layout.canonicalUrl,
    url: layout.canonicalUrl,
    name: layout.title,
    description: layout.description,
    inLanguage: lang,
    isPartOf: {
      '@type': 'WebSite',
      '@id': new URL('#website', siteUrl).href,
      name: siteName,
      url: `${siteUrl}/`,
    },
    ...(layout.sourceUrl ? { isBasedOn: layout.sourceUrl } : {}),
  })
  const close = '<' + '/script>'
  const ldScript = $derived(
    `<script type="application/ld+json">${JSON.stringify(ld).replaceAll('<', '\\u003c')}${close}`,
  )
</script>

<svelte:head>
  <SiteIdentity />
  <meta name="description" content={layout.description} />
  <link rel="canonical" href={layout.canonicalUrl} />
  <link rel="alternate" type="text/markdown" href={`${layout.canonicalPath}.md`} />
  <link rel="describedby" type="text/plain" href="/llms.txt" />
  <link rel="alternate" hreflang={lang === 'en' ? 'ja' : 'en'} href={layout.alternateUrl} />
  <link rel="alternate" hreflang={lang} href={layout.canonicalUrl} />
  <link
    rel="alternate"
    hreflang="x-default"
    href={lang === 'en' ? layout.canonicalUrl : layout.alternateUrl}
  />
  <title>{layout.title}</title>
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content={siteName} />
  <meta property="og:title" content={layout.title} />
  <meta property="og:description" content={layout.description} />
  <meta property="og:url" content={layout.canonicalUrl} />
  <meta property="og:locale" content={lang === 'ja' ? 'ja_JP' : 'en_US'} />
  <meta property="og:locale:alternate" content={lang === 'ja' ? 'en_US' : 'ja_JP'} />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content={layout.title} />
  <meta name="twitter:description" content={layout.description} />
  {@html ldScript}
</svelte:head>

<a class="skip-link" href="#main-content">{lang === 'ja' ? '本文へスキップ' : 'Skip to content'}</a>
<DocsHeader
  {lang}
  alternatePath={layout.alternatePath}
  serverVersion={layout.server?.routeVersion}
/>
<div class="shell">
  <DocsSidebar
    {lang}
    pathname={layout.pathname}
    activeSection={layout.activeSection}
    sections={layout.sections}
    items={layout.navigation}
    version={layout.versionPicker}
  />
  <main id="main-content" tabindex="-1">
    <PageActions {lang} pathname={layout.canonicalPath} sourceUrl={layout.sourceUrl} />
    {#if layout.server}<VersionNotice {lang} channel={layout.server.channel} />{/if}
    {@render children()}
  </main>
</div>
<DocsFooter {lang} links={layout.policies} />
