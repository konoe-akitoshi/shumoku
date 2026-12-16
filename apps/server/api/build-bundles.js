import { copyFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite-plus/pack'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const buildInfoDefines = {
  __SHUMOKU_VERSION__: JSON.stringify(process.env.SHUMOKU_VERSION ?? 'development'),
  __SHUMOKU_COMMIT__: JSON.stringify(process.env.SHUMOKU_COMMIT ?? ''),
  __SHUMOKU_BUILD_DATE__: JSON.stringify(process.env.SHUMOKU_BUILD_DATE ?? ''),
  __SHUMOKU_CHANNEL__: JSON.stringify(process.env.SHUMOKU_CHANNEL ?? 'development'),
}

// Bundle `dependencies` too: Vite+ Pack leaves them external by default.
const bundleOptions = {
  config: false,
  cwd: __dirname,
  platform: 'node',
  define: buildInfoDefines,
  // `dist/<name>.js`, beside what `tsc` writes there.
  fixedExtension: false,
  clean: false,
  dts: false,
  sourcemap: false,
  deps: { alwaysBundle: () => true, onlyBundle: false },
  outputOptions: { codeSplitting: false },
}

await build({
  ...bundleOptions,
  entry: { bundle: 'dist/api/src/index.js' },
  deps: { ...bundleOptions.deps, neverBundle: ['@resvg/resvg-js', '@node-rs/argon2', 'jsdom'] },
  loader: { '.sql': 'text' },
  alias: {
    '@shumoku/renderer/html/iife-string': path.resolve(
      __dirname,
      '../../../libs/@shumoku/renderer/dist/html/iife-string.js',
    ),
  },
})

// The derivation Worker is its OWN entry point: it is spawned at runtime via
// `new Worker(url)`, so the main bundle never imports it and Rolldown won't
// pick it up. Ship it as a sibling bundle — derivation.ts resolves
// `./derive-worker.js` next to the running entry in production.
await build({
  ...bundleOptions,
  entry: { 'derive-worker': 'dist/api/src/services/derive-worker.js' },
})

// The sandbox engine, its native extensions and its guest prelude are loaded
// next to the running entry too (see quickjs-vm.ts); the list comes from
// quickjs-vm.ts itself. The engine and extensions are WASM, copied from their
// package; `pnpm run build` has already written the prelude to dist/
// (build-guest-prelude.js).
const { SANDBOX_RUNTIME_ASSET_SOURCES } =
  await import('./dist/api/src/plugins/sandbox/quickjs-vm.js')
for (const asset of SANDBOX_RUNTIME_ASSET_SOURCES) {
  if (asset.package) {
    copyFileSync(fileURLToPath(import.meta.resolve(asset.package)), `dist/${asset.file}`)
  } else if (!existsSync(`dist/${asset.file}`)) {
    throw new Error(`dist/${asset.file} is missing; run \`pnpm run build\` first`)
  }
}

console.log(
  `Bundles created: dist/bundle.js, dist/derive-worker.js, ${SANDBOX_RUNTIME_ASSET_SOURCES.map((asset) => `dist/${asset.file}`).join(', ')}`,
)
