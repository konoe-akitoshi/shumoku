import { defineConfig } from 'vite-plus'

export default defineConfig({
  pack: {
    entry: 'src/shumoku.ts',
    platform: 'node',
    // Write `dist/shumoku.js`, the `bin` in package.json, and nothing beside it.
    fixedExtension: false,
    dts: false,
    sourcemap: false,
    // Bundle everything but `dependencies` (`@resvg/resvg-js`, a native addon).
    deps: { onlyBundle: false },
  },
})
