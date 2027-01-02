import path from 'node:path'
import valof from 'valof/eslint-plugin'
import type { OxlintConfig } from 'vite-plus/lint'

// The rules carry over Biome's recommended set (severity included) wherever Oxlint has the rule,
// plus the ones the repository made errors: no non-null assertion, no `any`, no unused variable or
// import, no banned type, and `for...of` (CLAUDE.md).
const error = 'error'
const warn = 'warn'

// A relative path into another package: from the repository root (`../libs/`, `../apps/`), or into a
// directory that has sources of its own (`../cli/src/`, `../../core/dist/`).
const anotherPackage = String.raw`^(\.\./)+((libs|apps)/|([^./][^/]*/)+(src|dist|test|scripts)/)`

const rules: OxlintConfig['rules'] = {
  // correctness
  'eslint/constructor-super': error,
  'eslint/for-direction': error,
  'eslint/getter-return': error,
  'eslint/no-async-promise-executor': error,
  'eslint/no-case-declarations': error,
  'eslint/no-class-assign': error,
  'eslint/no-compare-neg-zero': error,
  'eslint/no-const-assign': error,
  'eslint/no-constant-condition': error,
  'eslint/no-constructor-return': error,
  'eslint/no-control-regex': error,
  'eslint/no-debugger': error,
  'eslint/no-dupe-class-members': error,
  'eslint/no-dupe-else-if': error,
  'eslint/no-dupe-keys': error,
  'eslint/no-duplicate-case': error,
  'eslint/no-empty-character-class': error,
  'eslint/no-empty-pattern': error,
  'eslint/no-eval': error,
  'eslint/no-fallthrough': error,
  'eslint/no-func-assign': error,
  'eslint/no-global-assign': error,
  'eslint/no-import-assign': error,
  'eslint/no-inner-declarations': [error, 'functions', { blockScopedFunctions: 'allow' }],
  'eslint/no-label-var': error,
  'eslint/no-loss-of-precision': error,
  'eslint/no-misleading-character-class': error,
  'eslint/no-new-native-nonconstructor': error,
  'eslint/no-nonoctal-decimal-escape': error,
  'eslint/no-obj-calls': error,
  'eslint/no-redeclare': error,
  'eslint/no-restricted-imports': relativeImportsOutside(anotherPackage),
  'eslint/no-script-url': error,
  'eslint/no-self-assign': error,
  'eslint/no-self-compare': error,
  'eslint/no-setter-return': error,
  'eslint/no-shadow-restricted-names': error,
  'eslint/no-sparse-arrays': error,
  'eslint/no-this-before-super': error,
  'eslint/no-unreachable': error,
  'eslint/no-unsafe-finally': error,
  'eslint/no-unsafe-negation': error,
  'eslint/no-unsafe-optional-chaining': error,
  'eslint/no-unused-vars': [
    error,
    {
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
      caughtErrorsIgnorePattern: '^_',
      destructuredArrayIgnorePattern: '^_',
      ignoreRestSiblings: true,
    },
  ],
  'eslint/no-use-before-define': [
    error,
    { functions: false, classes: false, variables: false, typedefs: false },
  ],
  'eslint/no-with': error,
  'eslint/require-yield': error,
  'eslint/use-isnan': error,
  'eslint/valid-typeof': error,
  // `ignoreTypes` is on by default and would let a cycle through with one type-only import in it.
  'import/no-cycle': [error, { ignoreTypes: false }],
  'oxc/bad-min-max-func': error,
  'typescript/no-misused-new': error,
  'typescript/no-non-null-asserted-optional-chain': error,
  'typescript/no-unsafe-declaration-merging': error,
  'typescript/prefer-namespace-keyword': error,
  'unicorn/no-thenable': error,

  // suspicious
  'eslint/array-callback-return': error,
  'eslint/default-case-last': warn,
  'eslint/eqeqeq': [error, 'always', { null: 'ignore' }],
  'eslint/no-cond-assign': error,
  'eslint/no-ex-assign': warn,
  'eslint/no-irregular-whitespace': warn,
  'eslint/no-labels': [warn, { allowLoop: true }],
  'eslint/no-proto': warn,
  'eslint/no-prototype-builtins': warn,
  'eslint/no-template-curly-in-string': warn,
  'eslint/prefer-object-has-own': warn,
  'oxc/approx-constant': warn,
  'oxc/misrefactored-assign-op': warn,
  'oxc/no-const-enum': warn,
  'typescript/adjacent-overload-signatures': warn,
  'typescript/ban-ts-comment': [
    warn,
    { 'ts-ignore': true, 'ts-expect-error': false, 'ts-nocheck': false, 'ts-check': false },
  ],
  'typescript/no-duplicate-enum-values': warn,
  'typescript/no-empty-interface': error,
  'typescript/no-explicit-any': error,
  'typescript/no-extra-non-null-assertion': warn,
  'typescript/no-invalid-void-type': warn,
  'unicorn/no-document-cookie': warn,
  'unicorn/no-instanceof-array': warn,

  // complexity
  'eslint/no-extra-boolean-cast': warn,
  'eslint/no-extra-label': warn,
  'eslint/no-lone-blocks': warn,
  'eslint/no-regex-spaces': warn,
  'eslint/no-sequences': warn,
  'eslint/no-unneeded-ternary': warn,
  'eslint/no-unused-labels': warn,
  'eslint/no-unused-private-class-members': warn,
  'eslint/no-useless-backreference': warn,
  'eslint/no-useless-catch': warn,
  'eslint/no-useless-constructor': warn,
  'eslint/no-useless-escape': warn,
  'eslint/no-useless-rename': warn,
  'eslint/prefer-arrow-callback': warn,
  'eslint/prefer-numeric-literals': warn,
  'eslint/prefer-regex-literals': warn,
  'eslint/prefer-rest-params': warn,
  'typescript/no-empty-object-type': error,
  'typescript/no-this-alias': warn,
  'typescript/no-unnecessary-type-constraint': warn,
  'typescript/no-unsafe-function-type': error,
  'typescript/no-useless-empty-export': warn,
  'typescript/no-wrapper-object-types': error,
  'unicorn/no-static-only-class': warn,
  'unicorn/no-useless-switch-case': warn,
  'unicorn/prefer-array-flat-map': warn,
  'unicorn/prefer-array-index-of': warn,
  'unicorn/prefer-date-now': warn,

  // style
  'eslint/no-array-constructor': warn,
  'eslint/prefer-const': warn,
  'eslint/prefer-exponentiation-operator': warn,
  'eslint/radix': warn,
  'typescript/consistent-type-imports': [
    warn,
    { fixStyle: 'inline-type-imports', disallowTypeAnnotations: false },
  ],
  'typescript/no-non-null-assertion': error,
  // Not in Biome's set: CLAUDE.md asks for `for...of`.
  'typescript/prefer-for-of': error,
  'typescript/prefer-function-type': warn,
  'typescript/prefer-literal-enum-member': warn,
  'unicorn/prefer-node-protocol': warn,
}

const serverWebImports = {
  files: ['apps/server/web/**'],
  rules: {
    'eslint/no-restricted-imports': relativeImportsOutside(
      anotherPackage,
      String.raw`^(\.\./)+api/`,
    ),
  },
} satisfies NonNullable<OxlintConfig['overrides']>[number]

const pureDrawingImports = {
  // drawing/ and structure/ must stay pure JS (DOM/Svelte/Node-free) so they can run in
  // non-browser/non-Node runtimes such as QuickJS-in-WASM.
  files: [
    'libs/@shumoku/renderer/src/drawing/**/*.ts',
    'libs/@shumoku/renderer/src/structure/**/*.ts',
  ],
  rules: {
    'eslint/no-restricted-imports': [
      error,
      {
        paths: [
          {
            name: 'svelte',
            message: 'drawing/ and structure/ must stay pure JS without Svelte imports.',
          },
          {
            name: 'dompurify',
            message: 'drawing/ and structure/ must stay pure JS without DOMPurify imports.',
          },
        ],
        patterns: [
          {
            regex: anotherPackage,
            message: 'Import another package by its name, not by a relative path.',
          },
          {
            regex: '^svelte/',
            message: 'drawing/ and structure/ must stay pure JS without Svelte imports.',
          },
          {
            regex: '^node:',
            message: 'drawing/ and structure/ must stay pure JS without Node.js built-ins.',
          },
          {
            regex: String.raw`^(\.\./)+(components|lib|themes|icons)(/|$)`,
            message:
              'drawing/ and structure/ must not import renderer UI/theme/icon modules (components, lib, themes, icons).',
          },
        ],
      },
    ],
  },
} satisfies NonNullable<OxlintConfig['overrides']>[number]

const pureDrawingTestImports = {
  files: [
    'libs/@shumoku/renderer/src/drawing/**/*.test.ts',
    'libs/@shumoku/renderer/src/structure/**/*.test.ts',
  ],
  rules: {
    'eslint/no-restricted-imports': relativeImportsOutside(anotherPackage),
  },
} satisfies NonNullable<OxlintConfig['overrides']>[number]

const baseLint = {
  plugins: ['eslint', 'import', 'typescript', 'unicorn', 'oxc'],
  categories: { correctness: 'off' },
  // As Biome did, report a suppression comment that suppresses nothing.
  options: { reportUnusedDisableDirectives: 'warn' },
  rules,
  overrides: [serverWebImports, pureDrawingImports, pureDrawingTestImports],
  ignorePatterns: [
    '**/dist/**',
    '**/build/**',
    '**/.generated/**',
    '**/.svelte-kit/**',
    '**/.vercel/**',
  ],
} satisfies OxlintConfig

const docsSrcDir = path.resolve(import.meta.dirname, 'apps/docs/src')

/** The configuration `vp lint` reads through vite.config.ts. */
export const lint = {
  ...baseLint,
  jsPlugins: ['valof/eslint-plugin'],
  settings: {
    valof: {
      project: docsSrcDir,
    },
  },
  overrides: [
    ...baseLint.overrides,
    {
      // These read the source of a package that does not export what they need: the docs describe
      // the CLI's command, the Pages Function runs the docs' language negotiation, the Server's
      // scripts read the API, and the brand check compares the renderer's copy.
      files: [
        'apps/docs/src/lib/data/references/cli.ts',
        'apps/server/scripts/openapi.ts',
        'apps/server/scripts/runtime-assets.test.ts',
        'functions/*.ts',
        'scripts/check-brand-assets.ts',
      ],
      rules: {
        'eslint/no-restricted-imports': 'off',
      },
    },
    {
      files: ['apps/docs/src/**/*.ts'],
      rules: {
        // Valof pairs each type with a same-named companion object (`type X = ...; const X = ...`).
        // TypeScript itself checks illegal redeclarations within the type or value namespace.
        'eslint/no-redeclare': 'off',
        ...valof.configs.recommended.rules,
        'valof/no-data-type-outside-valof': error,
      },
    },
    {
      // `i18n.ts` is imported by Cloudflare Pages Functions (`functions/[[path]].ts`), where
      // `process.env.NODE_ENV` is not replaced by Vite, so it stays free of `valof` imports.
      files: ['apps/docs/src/lib/features/i18n/i18n.ts', 'apps/docs/src/**/*.test.ts'],
      rules: {
        'valof/no-data-type-outside-valof': 'off',
      },
    },
  ],
} satisfies OxlintConfig

// `rsvelte lint` reads this file and lints the Svelte components; `vp lint` lints the rest.
export default {
  ...baseLint,
  rules: {
    ...rules,
    // rsvelte 0.7.6 reports the parameter names of function types, such as `id` in
    // `onEdit: (id: string) => void`, as unused, and ignores `argsIgnorePattern`.
    'eslint/no-unused-vars': 'off',
    // The Svelte compiler's errors and warnings, the accessibility checks of the markup among
    // them. A warning is silenced where it occurs, with `<!-- svelte-ignore <code> -->`.
    'svelte/valid-compile': error,
  },
  ignorePatterns: [...baseLint.ignorePatterns, '**/*.{js,mjs,cjs,ts,mts,cts}'],
} satisfies OxlintConfig

function relativeImportsOutside(...regexes: string[]): [typeof error, object] {
  const message = 'Import another package by its name, not by a relative path.'
  return [error, { patterns: regexes.map((regex) => ({ regex, message })) }]
}
