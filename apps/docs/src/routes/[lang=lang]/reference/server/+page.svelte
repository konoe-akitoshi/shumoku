<script lang="ts">
  import Redirect from '#lib/components/Redirect.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<Redirect {...data} />
