<script lang="ts">
  import type { WebPage, WithContext } from 'schema-dts'
  import { SITE_NAME, SiteUrl } from '#lib/domain/site.ts'
  import type { DocsLayoutData } from '#lib/server/layout.ts'

  let { layout }: { layout: DocsLayoutData } = $props()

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
      '@id': SiteUrl.resolve(SiteUrl.docs(), '#website'),
      name: SITE_NAME,
      url: `${SiteUrl.docs()}/`,
    },
    ...(layout.sourceUrl ? { isBasedOn: layout.sourceUrl } : {}),
  })
  const close = '<' + '/script>'
  const ldScript = $derived(
    `<script type="application/ld+json">${JSON.stringify(ld).replaceAll('<', '\\u003c')}${close}`,
  )
</script>

<svelte:head>
  <meta name="description" content={layout.description} />
  <link rel="canonical" href={layout.canonicalUrl} />
  <link rel="alternate" type="text/markdown" href={`${layout.pathname}.md`} />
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
  <meta property="og:site_name" content={SITE_NAME} />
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
