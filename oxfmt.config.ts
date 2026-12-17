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
  ignorePatterns: [
    '**/*.{md,mdx,yml,yaml,toml,css}',
    '**/*.svg',
    '**/*.webmanifest',
    '**/dist/**',
    '**/build/**',
    '**/.generated/**',
    '**/.svelte-kit/**',
    '**/.vercel/**',
    'docs/slides/**',
    'apps/server/api/openapi.json',
    'apps/docs/references/**',
  ],
} satisfies OxfmtConfig
