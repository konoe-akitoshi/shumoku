import { fileURLToPath } from 'node:url'
import { build } from 'vite-plus/pack'

/**
 * Bundles the sandbox's guest prelude (Buffer, AbortController, and shims for
 * gaps in quickjs-wasi's native URL/URLSearchParams) into dist/guest-prelude.js.
 * It is evaluated inside each plugin VM, not by Node, so it is a plain script
 * (IIFE), not ESM. quickjs-vm.ts reads it at run time and never bundles it, so
 * `pnpm run build`, the dev launchers and the test setup run this first.
 *
 * `platform: 'neutral'` with `mainFields: ['main']` is deliberate:
 * `platform: 'browser'` makes Rolldown prefer abort-controller's `browser`
 * field, which assumes a native AbortController already exists (a no-op
 * passthrough) instead of its real polyfill.
 */
export default async function buildGuestPrelude() {
  await build({
    config: false,
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    entry: { 'guest-prelude': 'src/plugins/sandbox/guest-prelude-entry.ts' },
    platform: 'neutral',
    format: 'iife',
    // `dist/guest-prelude.js` (no `.iife` suffix), beside what `tsc` writes there.
    outputOptions: { entryFileNames: '[name].js' },
    clean: false,
    dts: false,
    sourcemap: false,
    // The VM has no module loader: bundle every import, `dependencies` too.
    deps: { alwaysBundle: () => true, onlyBundle: false },
    logLevel: 'warn',
    inputOptions: (options) => ({
      ...options,
      resolve: { ...options.resolve, mainFields: ['main'] },
    }),
  })
}

if (import.meta.main) await buildGuestPrelude()
