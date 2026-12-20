<script lang="ts">
  import RepositoryArticle from '#lib/features/article/RepositoryArticle.svelte'
  import DocsLayout from '#lib/shared/layout/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <RepositoryArticle lang={data.layout.lang} document={data.document} fallbackNote="english" />
</DocsLayout>
