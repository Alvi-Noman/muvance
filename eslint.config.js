import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist',
      '**/coverage',
      '**/.turbo',
      'apps/browser/release',
      'apps/scripts/.next',
      'apps/scripts/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: [
      'apps/web/**/*.{ts,tsx}',
      'apps/admin/**/*.{ts,tsx}',
      'apps/meet/**/*.{ts,tsx}',
      'apps/mail/**/*.{ts,tsx}',
      'apps/chat/**/*.{ts,tsx}',
      'apps/accounts/**/*.{ts,tsx}',
      'apps/browser/src/renderer/**/*.{ts,tsx}',
      'apps/extension/src/**/*.{ts,tsx}',
      'apps/academy/**/*.{ts,tsx}',
      'apps/pay/**/*.{ts,tsx}',
    ],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  // Script Studio (Next.js): React hooks rules; server and browser code side by side.
  {
    files: ['apps/scripts/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: [
      'apps/api/**/*.ts',
      '**/*.config.{js,ts}',
      'apps/browser/src/{main,preload,shared}/**/*.ts',
      'apps/browser/scripts/**/*.mjs',
      'apps/extension/scripts/**/*.mjs',
    ],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
