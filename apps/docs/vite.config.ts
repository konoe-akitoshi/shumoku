import { defineConfig } from 'vite-plus'

// Tasks for `vp run`. Astro does not read this file.
//
// Docs builds and typechecks are not cached: release discovery depends on external state.
// Uncached tasks also receive the whole environment (SHUMOKU_DOCS_*, GITHUB_TOKEN, and the
// variables Cloudflare Pages sets).
export default defineConfig({
  run: {
    tasks: {
      build: {
        command:
          'pnpm run generate && astro build && tsx scripts/generate/write-routes.ts && tsx scripts/generate/generate-machine-docs.ts && pagefind --site dist && tsx scripts/check/check-site-identity.ts',
        dependsOn: ['@shumoku/plugin-sdk#build'],
        cache: false,
      },
      typecheck: {
        command: 'pnpm run generate && astro check && tsc -p scripts',
        dependsOn: ['@shumoku/plugin-sdk#build'],
        cache: false,
      },
    },
  },
})
