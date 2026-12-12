import { copyFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'rolldown'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const buildInfoDefines = {
  __SHUMOKU_VERSION__: JSON.stringify(process.env.SHUMOKU_VERSION ?? 'development'),
  __SHUMOKU_COMMIT__: JSON.stringify(process.env.SHUMOKU_COMMIT ?? ''),
  __SHUMOKU_BUILD_DATE__: JSON.stringify(process.env.SHUMOKU_BUILD_DATE ?? ''),
  __SHUMOKU_CHANNEL__: JSON.stringify(process.env.SHUMOKU_CHANNEL ?? 'development'),
}

await build({
  input: 'dist/api/src/index.js',
  platform: 'node',
  // `rolldown` is imported only when no prebuilt guest prelude sits next to the bundle, which
  // the build below places there.
  external: ['@resvg/resvg-js', '@node-rs/argon2', 'jsdom', 'rolldown'],
  moduleTypes: { '.sql': 'text' },
  resolve: {
    alias: {
      '@shumoku/renderer-html/iife-string': path.resolve(
        __dirname,
        '../../../libs/@shumoku/renderer-html/dist/iife-string.js',
      ),
    },
  },
  transform: { define: buildInfoDefines },
  output: {
    file: 'dist/bundle.js',
    format: 'esm',
    codeSplitting: false,
  },
})

// The derivation Worker is its OWN entry point: it is spawned at runtime via
// `new Worker(url)`, so the main bundle never imports it and Rolldown won't
// pick it up. Ship it as a sibling bundle — derivation.ts resolves
// `./derive-worker.js` next to the running entry in production.
await build({
  input: 'dist/api/src/services/derive-worker.js',
  platform: 'node',
  transform: { define: buildInfoDefines },
  output: {
    file: 'dist/derive-worker.js',
    format: 'esm',
    codeSplitting: false,
  },
})

// The sandbox's guest prelude (Buffer, AbortController, and shims for gaps in
// quickjs-wasi's native URL/URLSearchParams) is evaluated *inside* each
// plugin VM, not by Node, so it needs its own plain-script (non-ESM)
// bundle — quickjs-vm.ts resolves `./guest-prelude.js` next to the running
// entry in production, matching the derive-worker.js sibling-bundle pattern
// above. `platform: 'neutral'` with `mainFields: ['main']` is deliberate:
// `platform: 'browser'` makes the bundler prefer abort-controller's `browser`
// field, which assumes a native AbortController already exists (a no-op
// passthrough) instead of its real polyfill.
await build({
  input: 'dist/api/src/plugins/sandbox/guest-prelude-entry.js',
  platform: 'neutral',
  resolve: { mainFields: ['main'] },
  output: {
    file: 'dist/guest-prelude.js',
    format: 'iife',
    codeSplitting: false,
  },
})

// The sandbox engine and its native extensions are loaded next to the running
// entry too (see quickjs-vm.ts). They're WASM, not JS, so they're copied as
// files rather than bundled; the list comes from quickjs-vm.ts itself.
const { SANDBOX_RUNTIME_ASSET_SOURCES } = await import(
  './dist/api/src/plugins/sandbox/quickjs-vm.js'
)
for (const asset of SANDBOX_RUNTIME_ASSET_SOURCES) {
  if (!asset.package) continue
  copyFileSync(fileURLToPath(import.meta.resolve(asset.package)), `dist/${asset.file}`)
}

console.log(
  `Bundles created: dist/bundle.js, dist/derive-worker.js, ${SANDBOX_RUNTIME_ASSET_SOURCES.map((asset) => `dist/${asset.file}`).join(', ')}`,
)
