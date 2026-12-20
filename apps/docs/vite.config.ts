import { access, copyFile } from 'node:fs/promises'
import adapter from '@sveltejs/adapter-static'
import { sveltekit } from '@sveltejs/kit/vite'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite-plus'

const brandAssets = [
  'favicon.ico',
  'favicon.svg',
  'favicon-96x96.png',
  'apple-touch-icon.png',
  'web-app-manifest-192x192.png',
  'web-app-manifest-512x512.png',
]

// Unprefixed links (e.g. `/server`, `/library/yaml`) are redirected to the visitor's language in
// production by `functions/[[path]].ts`. Record them during prerendering and verify their `/en`
// targets exist in `dist/` once the static adapter writes the build.
const unprefixedLinks = new Map<string, string>()
const staticAdapter = adapter({ pages: 'dist', assets: 'dist', strict: true })

export default defineConfig({
  plugins: [
    {
      // The icons live in the repository's `assets/`; `static/` gets a copy (gitignored).
      name: 'shumoku-brand-assets',
      async config() {
        for (const name of brandAssets) {
          await copyFile(
            new URL(`../../assets/${name}`, import.meta.url),
            new URL(`./static/${name}`, import.meta.url),
          )
        }
      },
    },
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: {
        ...staticAdapter,
        async adapt(builder) {
          await staticAdapter.adapt(builder)
          for (const [pathname, referrer] of unprefixedLinks) {
            const clean = pathname.replace(/\/+$/, '')
            const base = new URL(`./dist/en${clean}`, import.meta.url)
            const candidates = [
              base,
              new URL(`${base.href}.html`),
              new URL(`${base.href}/index.html`),
            ]
            const exists = await Promise.all(
              candidates.map((file) =>
                access(file).then(
                  () => true,
                  () => false,
                ),
              ),
            )
            if (!exists.some(Boolean)) {
              throw new Error(`Unresolved unprefixed link ${pathname} (linked from ${referrer})`)
            }
          }
          unprefixedLinks.clear()
        },
      },
      // The pages' CSS (about 14 KB) goes into each page, so that the first paint does not wait
      // for a stylesheet.
      inlineStyleThreshold: 32_768,
      // The default, the build time, changes every build and keeps the Vite+ cache from hitting.
      version: {
        name: process.env['SHUMOKU_DOCS_COMMIT'] ?? process.env['CF_PAGES_COMMIT_SHA'] ?? 'local',
      },
      paths: { origin: 'https://docs.shumoku.dev', relative: false },
      prerender: {
        // Fail if any route is missing from prerendering, except `server/beta`, which has no pages
        // when no beta release exists.
        handleUnseenRoutes: ({ routes, message }) => {
          if (routes.some((route) => route !== '/[lang=lang]/server/beta')) {
            throw new Error(message)
          }
        },
        // Fail on any broken internal link or missing `.md`/`llms.txt`. Unprefixed page links are
        // verified against `/en` once the static output is written.
        handleHttpError: ({ status, path, referrer, message }) => {
          const isUnprefixedPage =
            status === 404 &&
            !/^\/(en|ja)(\/|$)/.test(path) &&
            !/\.(md|txt|xml|json|png|svg|ico|css|js)$/.test(path)
          if (isUnprefixedPage) {
            unprefixedLinks.set(path, referrer ?? 'unknown')
            return
          }
          throw new Error(`${message} (linked from ${referrer})`)
        },
      },
    }),
  ],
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
        command: 'vite build && tsx scripts/check/check-site-identity.ts',
        dependsOn: ['server-docs'],
        cache: { env: ['SHUMOKU_DOCS_COMMIT', 'CF_PAGES_COMMIT_SHA'] },
      },
      typecheck: {
        command: 'svelte-kit sync && rsvelte typecheck && tsc -p scripts',
        // `tsc -p scripts` reads the plugins' types, which need the plugin SDK's build.
        dependsOn: ['@shumoku/plugin-sdk#build'],
      },
    },
  },
})
