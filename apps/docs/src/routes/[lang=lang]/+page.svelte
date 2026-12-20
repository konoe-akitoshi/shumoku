<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  const lang = $derived(data.layout.lang)
  const text = $derived(data.text)
</script>

<DocsLayout layout={data.layout}>
  <p class="eyebrow">Shumoku documentation</p>
  <h1>{text.title}</h1>
  <p class="lead">{text.description}</p>
  <div class="cards home-cards">
    <a class="card" href={`/${lang}/getting-started`}>
      <strong>{text.start}</strong><span>{text.startDescription}</span>
    </a>
    <a class="card" href={`/${lang}/library`}>
      <strong>{text.library}</strong><span>{text.libraryDescription}</span>
    </a>
    <a class="card" href={`/${lang}/cli`}>
      <strong>{text.cli}</strong><span>{text.cliDescription}</span>
    </a>
    <a class="card" href={data.serverPath}>
      <strong>{text.server}</strong><span>{text.serverDescription}</span>
    </a>
    <a class="card" href={`/${lang}/overview`}>
      <strong>{text.project}</strong><span>{text.projectDescription}</span>
    </a>
  </div>
</DocsLayout>
