<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <p class="eyebrow">{data.eyebrow}</p>
  <h1>{data.title}</h1>
  <p class="lead">{data.description}</p>
  <div class="markdown-body">{@html data.html}</div>
</DocsLayout>
