<script lang="ts">
  import Redirect from '#lib/components/Redirect.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<Redirect
  destination={data.destination}
  title="Shumoku Server"
  label={`Shumoku Server ${data.version}`}
/>
