import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/coverage/**', 'playwright-report/**', 'test-results/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      'no-restricted-exports': ['error', { restrictDefaultExports: { direct: true } }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // The simulation must be deterministic: time and randomness are passed in or seeded.
    files: ['packages/shared/src/**/*.ts'],
    languageOptions: {
      globals: {},
    },
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded PRNG in WorldState.' },
        { object: 'Date', property: 'now', message: 'Pass time into the sim explicitly.' },
        { object: 'performance', property: 'now', message: 'Pass time into the sim explicitly.' },
      ],
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'process',
        'setTimeout',
        'setInterval',
      ],
    },
  },
  {
    // Tests may assert presence with `!`; a wrong assumption fails the test loudly anyway.
    files: ['**/test/**/*.ts', 'e2e/**/*.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  {
    // Config files (and Playwright's global setup) require default exports.
    files: ['*.config.{js,ts}', '**/*.config.{js,ts}', 'e2e/global-setup.ts'],
    rules: { 'no-restricted-exports': 'off' },
  },
  prettier,
);
