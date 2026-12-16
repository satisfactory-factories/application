import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import importX from 'eslint-plugin-import-x'
import sonarjs from 'eslint-plugin-sonarjs'

export default tseslint.config(
  {
    ignores: [
      'node_modules/',
      'dist/',
      'data/', // Docker mongo volume (root-owned)
      'init-mongo.js',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  sonarjs.configs.recommended,
  {
    // SonarJS is the quality gate: its findings fail lint-check like any other error.
    // Pre-existing ones are frozen in eslint-suppressions.json; new code gets none.
    rules: {
      // Rewrites `!(x > 0)` as `x <= 0`, which flips the result for undefined and NaN.
      // That idiom is a deliberate guard in the calculation code.
      'sonarjs/no-inverted-boolean-check': 'off',
      // A TODO is a note left on purpose, not a defect.
      'sonarjs/todo-tag': 'off',
      // `void x` here is always a deliberate read: a reactive dependency the computed must
      // track, or a binding kept only to be thrown away.
      'sonarjs/void-use': 'off',
    },
  },
  {
    files: ['test/**', '**/*.spec.ts'],
    rules: {
      // The engine rounds its numbers on purpose, and the specs assert that exact rounding.
      'sonarjs/no-floating-point-equality': 'off',
      // Fixtures: local servers, test accounts and loopback addresses are the point.
      'sonarjs/no-hardcoded-ip': 'off',
      'sonarjs/no-hardcoded-passwords': 'off',
      'sonarjs/no-clear-text-protocols': 'off',
      // Assertions often live in shared helpers, which this rule cannot see into.
      'sonarjs/assertions-in-tests': 'off',
      // Style preferences for tests rather than defects.
      'sonarjs/parameterized-tests': 'off',
      'sonarjs/no-identical-functions': 'off',
    },
  },
  {
    languageOptions: {
      globals: globals.node, // Node.js environment (was env: { node: true })
    },
  },
  {
    // Plain JS config files (jest.config.js etc.) are CommonJS
    files: ['**/*.js', '**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
    },
  },
  {
    plugins: {
      'import-x': importX,
    },
    settings: {
      'import-x/resolver': {
        typescript: {
          alwaysTryTypes: true, // Always try to resolve types under `@types` directory even if not explicitly imported
        },
        node: {
          extensions: ['.js', '.jsx', '.ts', '.tsx'], // Include TypeScript extensions
        },
      },
    },
    rules: {
      // General ESLint rules
      'no-console': 'off', // Don't warn on console.logs
      'no-unused-vars': 'off', // Disable as it conflicts with @typescript-eslint/no-unused-vars
      'no-empty-function': 'off', // Disable as it conflicts with @typescript-eslint/no-empty-function

      // TypeScript-specific rules
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }], // Warn on unused variables except those starting with "_"
      '@typescript-eslint/no-empty-function': ['warn'], // Warn on empty functions
      '@typescript-eslint/explicit-module-boundary-types': 'off', // Disable explicit return types for simplicity
      '@typescript-eslint/no-explicit-any': 'warn', // Discourage use of `any`, but allow it with a warning

      // Import rules
      'import-x/order': [
        'warn',
        {
          groups: ['builtin', 'external', 'internal', ['parent', 'sibling', 'index']],
          'newlines-between': 'always',
        },
      ],
    },
  },
)
