import adapter from '@sveltejs/adapter-static'
import { sveltekit } from '@sveltejs/kit/vite'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

import server from '../package.json' with { type: 'json' }

export default defineConfig({
  plugins: [
    tailwindcss(),
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: adapter({
        pages: 'build',
        assets: 'build',
        fallback: 'index.html',
        precompress: false,
        strict: true,
      }),
      // The default, the build time, changes every build and keeps the Vite+ cache from hitting.
      // The Web UI ships with the Server, so its release version marks a new build.
      version: { name: server.version },

      // `script-src 'self'` blocks inline `on*` handlers, `javascript:` and
      // injected <script>; hash mode passes SvelteKit's own bootstrap. This
      // constrains only script/object/base, so runtime <style>, inline styles and
      // external icon images keep working.
      csp: {
        mode: 'hash',
        directives: {
          'script-src': ['self'],
          'object-src': ['none'],
          'base-uri': ['self'],
        },
      },
    }),
  ],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      '/ws': {
        target: 'ws://127.0.0.1:8080',
        ws: true,
      },
    },
  },
})
