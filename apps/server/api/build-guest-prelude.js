import { fileURLToPath } from 'node:url'
import { build } from 'rolldown'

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
    input: fileURLToPath(new URL('./src/plugins/sandbox/guest-prelude-entry.ts', import.meta.url)),
    platform: 'neutral',
    resolve: { mainFields: ['main'] },
    logLevel: 'warn',
    output: {
      file: fileURLToPath(new URL('./dist/guest-prelude.js', import.meta.url)),
      format: 'iife',
      codeSplitting: false,
    },
  })
}

if (import.meta.main) await buildGuestPrelude()
