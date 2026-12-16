import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

// The static entries as plain server JS: the kit's Svelte components are compiled for the server
// and svelte's runtime is bundled in, so Node can import them with no plugin. `static` draws an
// SVG; `html` wraps it in a standalone page. They share their chunks.
export default defineConfig({
  plugins: [svelte()],
  publicDir: false,
  build: {
    ssr: true,
    outDir: 'dist/ssr',
    emptyOutDir: true,
    rollupOptions: {
      input: { static: 'src/static.ts', html: 'src/html/index.ts' },
      output: { entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js' },
    },
  },
  ssr: {
    // Only @shumoku/core is a dependency of the output; svelte is bundled.
    noExternal: ['svelte'],
    external: ['@shumoku/core'],
    target: 'node',
  },
})
