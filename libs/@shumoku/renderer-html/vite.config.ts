import { defineConfig } from 'vite-plus'

// The IIFE bundle for standalone pages. `tsc` writes the rest of `dist/`, so it is kept.
export default defineConfig({
  pack: {
    entry: { 'shumoku-interactive': 'src/html/iife-entry.ts' },
    platform: 'browser',
    format: 'iife',
    minify: true,
    clean: false,
    dts: false,
    sourcemap: false,
  },
})
