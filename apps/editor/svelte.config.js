import adapter from '@sveltejs/adapter-vercel'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import pkg from './package.json' with { type: 'json' }

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({
      runtime: 'nodejs24.x',
    }),
    // The default, the build time, changes every build and keeps the Vite+ cache from hitting.
    // A deploy on Vercel gets its commit, so that open tabs reload after a redeploy.
    version: { name: process.env.VERCEL_GIT_COMMIT_SHA ?? pkg.version },
  },
}

export default config
