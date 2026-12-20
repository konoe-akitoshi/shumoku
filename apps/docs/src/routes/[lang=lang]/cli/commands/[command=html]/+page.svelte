<script lang="ts">
  import DocsLayout from '#lib/features/docs-shell/DocsLayout.svelte'
  import CliCommand from '#lib/features/reference/cli/CliCommand.svelte'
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
