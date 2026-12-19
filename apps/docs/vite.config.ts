import { defineConfig } from 'vite-plus'

// Tasks for `vp run`. Astro does not read this file.
export default defineConfig({
  run: {
    tasks: {
      // Regenerates the committed references in `references/` from the code. Not cached: its
      // result is the files in the working tree, which CI compares with the commit.
      references: {
        command: 'pnpm run generate:references',
        // The generators import the plugins and the Server API, which read these builds.
        dependsOn: ['@shumoku/core#build', '@shumoku/plugin-sdk#build'],
        cache: false,
      },
      // `SHUMOKU_DOCS_*` select the Server versions and the release the artifact describes, and
      // with CF_PAGES_COMMIT_SHA the commit the pages link to (`documentationSourceCommit`).
      // GITHUB_TOKEN only authenticates the release download.
      build: {
        command:
          'pnpm run generate && astro build && tsx scripts/generate/write-routes.ts && tsx scripts/generate/generate-machine-docs.ts && pagefind --site dist && tsx scripts/check/check-site-identity.ts',
        cache: { env: ['SHUMOKU_DOCS_*', 'CF_PAGES_COMMIT_SHA'], untrackedEnv: ['GITHUB_TOKEN'] },
      },
      typecheck: {
        command: 'pnpm run generate && astro check && tsc -p scripts',
        // `tsc -p scripts` reads the plugins' types, which need the plugin SDK's build.
        dependsOn: ['@shumoku/plugin-sdk#build'],
        cache: { env: ['SHUMOKU_DOCS_*', 'CF_PAGES_COMMIT_SHA'], untrackedEnv: ['GITHUB_TOKEN'] },
      },
    },
  },
})
