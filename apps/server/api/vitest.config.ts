import { defineConfig } from 'vitest/config'

// `src/` holds the unit tests; `test/` holds the tests that open a temporary database.
export default defineConfig({
  plugins: [
    {
      // Migrations import their `.sql` files as text, as the bundle does (`loader` in build-bundles.js).
      name: 'sql-as-text',
      transform(code, id) {
        if (!id.endsWith('.sql')) return null
        return { code: `export default ${JSON.stringify(code)}`, map: null }
      },
    },
  ],
  test: {
    // The sandbox reads the prebuilt guest prelude; build it from the current source first.
    globalSetup: ['./build-guest-prelude.js'],
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    passWithNoTests: true,
  },
})
