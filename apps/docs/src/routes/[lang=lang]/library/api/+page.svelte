<script lang="ts">
  import DocsLayout from '#lib/components/DocsLayout.svelte'
  import CoreIndex from '#lib/components/reference/CoreIndex.svelte'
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
