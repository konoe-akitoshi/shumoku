<script lang="ts">
  import CliCommand from '#lib/features/reference/cli/CliCommand.svelte'
  import DocsLayout from '#lib/shared/layout/DocsLayout.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<DocsLayout layout={data.layout}>
  <CliCommand
    lang={data.layout.lang}
    command={data.command}
    packageName={data.packageName}
    packageVersion={data.packageVersion}
    source={data.source}
  />
</DocsLayout>
