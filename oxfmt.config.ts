import type { OxfmtConfig } from 'vite-plus/fmt'

// `vp fmt` reads these options through vite.config.ts. `rsvelte format` reads this file and
// formats the Svelte components, which Oxfmt leaves alone while `svelte` is unset.
export default {
  singleQuote: true,
  semi: false,
  trailingComma: 'all',
  printWidth: 100,
  sortPackageJson: false,
  // As Biome's organizeImports did: no blank line between groups, and a blank line starts a
  // new run of imports.
  sortImports: { newlinesBetween: false, partitionByNewline: true },
  // Astro collapses whitespace as HTML does (`compressHTML: true` in apps/docs). The default,
  // `jsx`, breaks lines where they add a visible space.
  astro: { compressHTML: 'html' },
  ignorePatterns: [
    '**/*.{md,mdx,yml,yaml,toml,css}',
    '**/*.svg',
    '**/*.webmanifest',
    '**/dist/**',
    '**/build/**',
    '**/.astro/**',
    '**/.generated/**',
    '**/.svelte-kit/**',
    '**/.vercel/**',
    'docs/slides/**',
    'apps/server/api/openapi.json',
    'apps/server/web/src/lib/api.generated.ts',
    // Byte-for-byte experiment fixtures and generated reports: their hashes are recorded in the
    // archive manifest and regression checkpoints.
    'docs/experiments/2026-09-13-network-layout/archive/*.json',
    'docs/experiments/2026-09-13-network-layout/structure-analysis/report.json',
  ],
} satisfies OxfmtConfig
