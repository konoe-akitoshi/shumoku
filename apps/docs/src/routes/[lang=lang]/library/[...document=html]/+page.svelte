<script lang="ts">
  import RepositoryArticle from '#lib/features/article/RepositoryArticle.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<RepositoryArticle lang={data.layout.lang} document={data.document} fallbackNote="english" />
