<script lang="ts">
  import DocsLayout from '#lib/components/DocsLayout.svelte'
  import RepositoryArticle from '#lib/components/RepositoryArticle.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <RepositoryArticle lang={data.layout.lang} document={data.document} fallbackNote="english" />
</DocsLayout>
