<script lang="ts">
  import { SITE_NAME } from '#lib/domain/site.ts'
  import type { LayoutProps } from './$types'

  let { children }: LayoutProps = $props()

  // A literal closing script tag would end this component's own <script>.
  const close = '<' + '/script>'
  // Runs before first paint, so the page never flashes the other theme.
  const theme = `<script>(()=>{let t=null;try{t=localStorage.getItem('theme')}catch{}document.documentElement.dataset.theme=t==='dark'||t==='light'?t:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'})()${close}`
</script>

<svelte:head>
  <link rel="icon" href="/favicon.ico" sizes="any" />
  <link rel="icon" type="image/png" href="/favicon-96x96.png" sizes="96x96" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
  <link rel="manifest" href="/site.webmanifest" />
  <meta name="application-name" content={SITE_NAME} />
  {@html theme}
</svelte:head>

{@render children()}
