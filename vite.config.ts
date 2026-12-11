import { defineConfig } from 'vite-plus'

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
})
