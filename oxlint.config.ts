import type { OxlintConfig } from 'vite-plus/lint'

// The rules carry over Biome's recommended set (severity included) wherever Oxlint has the rule,
// plus the ones the repository made errors: no non-null assertion, no `any`, no unused variable or
// import, no banned type, and `for...of` (CLAUDE.md).
const error = 'error'
const warn = 'warn'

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

/** The configuration `vp lint` reads through vite.config.ts. */
export const lint = {
  plugins: ['eslint', 'typescript', 'unicorn', 'oxc'],
  categories: { correctness: 'off' },
  // As Biome did, report a suppression comment that suppresses nothing.
  options: { reportUnusedDisableDirectives: 'warn' },
  rules,
  overrides: [
    {
      // Archived experiment scripts, kept as they ran.
      files: ['docs/experiments/*/archive/**'],
      rules: { 'eslint/prefer-const': 'off' },
    },
  ],
  ignorePatterns: [
    '**/dist/**',
    '**/build/**',
    '**/.astro/**',
    '**/.generated/**',
    '**/.svelte-kit/**',
    '**/.vercel/**',
    'apps/server/web/src/lib/api.generated.ts',
  ],
} satisfies OxlintConfig

// `rsvelte lint` reads this file and lints the Svelte components; `vp lint` lints the rest.
export default {
  ...lint,
  rules: {
    ...rules,
    // rsvelte 0.7.6 reports the parameter names of function types, such as `id` in
    // `onEdit: (id: string) => void`, as unused, and ignores `argsIgnorePattern`.
    'eslint/no-unused-vars': 'off',
    // The Svelte compiler's errors and warnings, the accessibility checks of the markup among
    // them. A warning is silenced where it occurs, with `<!-- svelte-ignore <code> -->`.
    'svelte/valid-compile': error,
  },
  ignorePatterns: [...lint.ignorePatterns, '**/*.{js,mjs,cjs,ts,mts,cts}'],
} satisfies OxlintConfig
