// Flat config (ESLint 9). Lints the native-TypeScript sources without a
// type-checking pass — matches the project's no-build, erasable-syntax-only setup.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'references/**',
      'simulator/explorer/data.js',
      'simulator/explorer/hospitals.js',
      'simulator/explorer/rand.js',
    ],
  },
  {
    files: ['**/*.ts', '**/*.mjs', '**/*.js'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    // The simulator's map runs in a browser, not in Node.
    files: ['simulator/explorer/*.js'],
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
