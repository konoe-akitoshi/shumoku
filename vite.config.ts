import { defineConfig } from 'vite-plus'

const typeChecked = /\.(ts|mts|tsx|svelte)$/

export default defineConfig({
  run: {
    // Cache package.json scripts too. `vp run -r build` runs each package's `build` script.
    cache: { scripts: true },
    tasks: {
      // Build every package that another workspace package depends on, before `lint` and
      // `typecheck` read their `dist/`. The packages left out are the ones nothing depends on.
      'build:deps':
        "vp run --filter '!{.}' --filter '!@shumoku/server' --filter '!@shumoku/docs' --filter '!@shumoku/editor' --filter '!@shumoku/cli' build",
    },
  },
  // `vp staged`, run by .vite-hooks/pre-commit. Files that Biome fixes are staged again.
  staged: {
    '*.{js,ts,mjs,mts,jsx,tsx,svelte,json,jsonc}': (files) => [
      `biome check --write ${files.map((file) => JSON.stringify(file)).join(' ')}`,
      'pnpm run lint',
      ...(files.some((file) => typeChecked.test(file)) ? ['pnpm run typecheck'] : []),
    ],
  },
})
