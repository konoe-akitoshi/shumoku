<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  const lang = $derived(data.layout.lang)
  const labels = $derived(data.labels)
</script>

<DocsLayout layout={data.layout}>
  <h1>{labels.title}</h1>
  <p class="lead">{labels.intro}</p>
  <div class="cards">
    <a class="card" href={`/${lang}/library`}>
      <strong>{labels.library}</strong><br />{labels.libraryDescription}
    </a>
    <a class="card" href={`/${lang}/cli`}>
      <strong>{labels.cli}</strong><br />{labels.cliDescription}
    </a>
    <a class="card" href={data.serverPath}>
      <strong>{labels.server}</strong><br />{labels.serverDescription}
    </a>
    <a class="card" href="https://editor.shumoku.dev/">
      <strong>{labels.editor}</strong><br />{labels.editorDescription}
    </a>
    <a class="card" href="https://www.shumoku.dev/">
      <strong>{labels.playground}</strong><br />{labels.playgroundDescription}
    </a>
  </div>
</DocsLayout>
