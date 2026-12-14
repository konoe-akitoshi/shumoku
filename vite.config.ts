import { defineConfig } from 'vite-plus'
import fmt from './oxfmt.config.ts'
import { lint } from './oxlint.config.ts'

const typeChecked = /\.(ts|mts|tsx|svelte)$/
const quote = (files: string[]) => files.map((file) => JSON.stringify(file)).join(' ')

export default defineConfig({
  fmt,
  // `rsvelte lint` lints the Svelte components (oxlint.config.ts).
  lint: { ...lint, ignorePatterns: [...lint.ignorePatterns, '**/*.svelte'] },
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
  // `vp staged`, run by .vite-hooks/pre-commit. Files that the fixes change are staged again.
  staged: {
    '*.{js,ts,mjs,mts,jsx,tsx,svelte,astro,html,json,jsonc}': (files) => {
      const svelte = files.filter((file) => file.endsWith('.svelte'))
      const rest = files.filter((file) => !file.endsWith('.svelte'))
      return [
        ...(rest.length > 0 ? [`vp check --fix ${quote(rest)}`] : []),
        ...(svelte.length > 0
          ? [`rsvelte lint --fix ${quote(svelte)}`, `rsvelte format ${quote(svelte)}`]
          : []),
        'pnpm run lint',
        ...(files.some((file) => typeChecked.test(file)) ? ['pnpm run typecheck'] : []),
      ]
    },
  },
})
