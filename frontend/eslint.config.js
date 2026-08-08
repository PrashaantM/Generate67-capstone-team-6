import js from '@eslint/js'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'

export default [
  { ignores: ['dist/**', 'coverage/**', 'node_modules/**'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
      globals: {
        ...globals.browser,
        ...globals.es2021,
      },
    },
    plugins: {
      react,
      'react-hooks': reactHooks,
    },
    rules: {
      // Marks components referenced only via JSX (<Modal />) as used, so
      // no-unused-vars below doesn't flag every imported component as a
      // dead import -- the base rule has no JSX awareness on its own.
      'react/jsx-uses-vars': 'error',
      // Classic hooks rule pair -- matches the react-hooks/exhaustive-deps
      // suppressions already present across ~16 files in this codebase, so
      // those suppressions are now checked against something real instead
      // of being unenforced comments.
      ...reactHooks.configs.recommended.rules,
      // React 17+ JSX transform doesn't need React in scope.
      'no-unused-vars': ['warn', { varsIgnorePattern: '^React$', args: 'none' }],
      'no-await-in-loop': 'warn',
    },
  },
  {
    files: ['**/*.test.{js,jsx}', 'src/tests/**/*.{js,jsx}'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      // Test files intentionally build fixtures/mocks with unused destructured
      // fields sometimes; keep the signal for source files stricter.
      'no-unused-vars': 'off',
    },
  },
]
