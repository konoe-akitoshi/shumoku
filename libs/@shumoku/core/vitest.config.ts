import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // The drawing and theme tests solve whole networks. A test that takes 200ms alone can pass
    // vitest's default 5s in CI, where every package's tests share the runner's CPUs.
    testTimeout: 30_000,
  },
})
