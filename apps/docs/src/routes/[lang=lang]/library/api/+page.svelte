<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import CoreIndex from '#lib/features/reference/core/CoreIndex.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <CoreIndex
    lang={data.layout.lang}
    packageInfo={data.packageInfo}
    symbols={data.symbols}
    basePath={`/${data.layout.lang}/library/api`}
  />
</DocsLayout>
