<script lang="ts">
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<p class="eyebrow">{data.eyebrow}</p>
<h1>{data.title}</h1>
<p class="lead">{data.description}</p>
<div class="markdown-body">{@html data.html}</div>
