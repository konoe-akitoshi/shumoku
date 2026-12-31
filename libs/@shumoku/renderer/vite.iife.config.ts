import { defineConfig } from 'vite'

// The interactive runtime of the standalone HTML page, as one IIFE that the page inlines.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist/html',
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: 'src/html/iife-entry.ts',
      formats: ['iife'],
      name: 'ShumokuInteractiveBundle',
      fileName: () => 'shumoku-interactive.iife.js',
    },
  },
})
