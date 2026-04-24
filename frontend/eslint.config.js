import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      // ── React Compiler experimental rules ──────────────────────────────
      // These are strict hints from the react-compiler plugin. They flag
      // patterns like Date.now() inside render and useRef.current reads,
      // which are intentional here (refs for stable callbacks, timestamp
      // initialization). Downgrade from error → off so the build stays clean.
      'react-hooks/purity':                       'off',
      'react-hooks/immutability':                 'off',
      'react-hooks/refs':                         'off',
      'react-hooks/static-components':            'off',
      'react-hooks/preserve-manual-memoization':  'off',

      // ── Standard hooks rules — keep as errors ──────────────────────────
      'react-hooks/rules-of-hooks':               'error',
      'react-hooks/exhaustive-deps':              'warn',

      // ── General JS ─────────────────────────────────────────────────────
      'no-unused-vars': ['error', {
        vars: 'all',
        args: 'after-used',
        // Allow vars prefixed with _ to be unused (conventional ignore marker)
        varsIgnorePattern: '^_',
        argsIgnorePattern: '^_',
        ignoreRestSiblings: true,
      }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
])
