<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import RepositoryArticle from '#lib/features/repository-docs/RepositoryArticle.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <RepositoryArticle lang={data.layout.lang} document={data.document} fallbackNote="english" />
</DocsLayout>
