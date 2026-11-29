import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist', '**/coverage', '**/.turbo', 'apps/browser/release'] },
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
    ],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    files: [
      'apps/api/**/*.ts',
      '**/*.config.{js,ts}',
      'apps/browser/src/{main,preload,shared}/**/*.ts',
      'apps/browser/scripts/**/*.mjs',
    ],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
