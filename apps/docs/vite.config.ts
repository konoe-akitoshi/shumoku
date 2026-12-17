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
      // Writes `.generated/`: the Server guide index, the working tree's Server artifact and the
      // Server versions to build. Not cached: with `SHUMOKU_DOCS_SERVER_RELEASES=github`, the
      // versions come from GitHub Releases, which no file or variable in the cache key tracks.
      // The tasks below read its output, so a new release misses their cache.
      'server-docs': {
        command: 'pnpm run generate',
        cache: false,
      },
      // SHUMOKU_DOCS_COMMIT and CF_PAGES_COMMIT_SHA name the commit the pages link to
      // (`documentationSourceCommit`).
      build: {
        command:
          'astro build && tsx scripts/generate/write-routes.ts && tsx scripts/generate/generate-machine-docs.ts && pagefind --site dist && tsx scripts/check/check-site-identity.ts',
        dependsOn: ['server-docs'],
        cache: { env: ['SHUMOKU_DOCS_COMMIT', 'CF_PAGES_COMMIT_SHA'] },
      },
      typecheck: {
        command: 'astro check && tsc -p scripts',
        // `tsc -p scripts` reads the plugins' types, which need the plugin SDK's build.
        dependsOn: ['@shumoku/plugin-sdk#build'],
      },
    },
  },
})
