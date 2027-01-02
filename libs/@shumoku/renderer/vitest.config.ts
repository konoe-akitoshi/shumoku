import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

const dir = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    alias: [
      {
        find: '@shumoku/core/fixtures',
        replacement: path.resolve(dir, '../core/src/fixtures/index.ts'),
      },
      { find: '@shumoku/core', replacement: path.resolve(dir, '../core/src/index.ts') },
    ],
  },
  test: {
    include: ['src/**/*.test.ts'],
    passWithNoTests: true,
  },
})
