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
    // The drawing and theme tests solve whole networks. A test that takes 200ms alone can pass
    // vitest's default 5s in CI, where every package's tests share the runner's CPUs.
    testTimeout: 30_000,
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
          exclude: ['src/tests/{integration,golden}/**'],
        },
      },
      {
        extends: true,
        test: { name: 'integration', include: ['src/tests/integration/**/*.test.ts'] },
      },
      {
        extends: true,
        test: { name: 'golden', include: ['src/tests/golden/**/*.test.ts'] },
      },
    ],
  },
})
