import { readFileSync } from 'node:fs'
import adapter from '@sveltejs/adapter-vercel'
import { sveltekit } from '@sveltejs/kit/vite'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import wasm from 'vite-plugin-wasm'

const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

const version = process.env['SHUMOKU_EDITOR_VERSION'] ?? manifest.version
const vercelEnvironment = process.env['VERCEL_TARGET_ENV'] ?? process.env['VERCEL_ENV']
const channel =
  process.env['SHUMOKU_EDITOR_CHANNEL'] ??
  (version.includes('-beta.')
    ? 'beta'
    : vercelEnvironment === 'production'
      ? 'stable'
      : vercelEnvironment === 'preview'
        ? 'preview'
        : 'development')

export default defineConfig({
  define: {
    __SHUMOKU_EDITOR_VERSION__: JSON.stringify(version),
    __SHUMOKU_EDITOR_COMMIT__: JSON.stringify(
      process.env['SHUMOKU_EDITOR_COMMIT'] ?? process.env['VERCEL_GIT_COMMIT_SHA'] ?? '',
    ),
    __SHUMOKU_EDITOR_CHANNEL__: JSON.stringify(channel),
  },
  plugins: [
    tailwindcss(),
    wasm(),
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: adapter({
        runtime: 'nodejs24.x',
      }),
      // The default, the build time, changes every build and keeps the Vite+ cache from hitting.
      // A deploy on Vercel gets its commit, so that open tabs reload after a redeploy.
      version: { name: process.env['VERCEL_GIT_COMMIT_SHA'] ?? manifest.version },
    }),
  ],
})
