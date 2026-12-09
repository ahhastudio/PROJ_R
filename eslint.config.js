import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

const PURE = ['src/core/**', 'src/sim/**'];

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'public', 'src/vendor', '.superpowers'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  {
    files: PURE,
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['three', 'three/*'], message: 'pure layer: no three.js' },
        { group: ['**/app/**', '**/view/**', '**/ui/**', '@pixelfx/*'], message: 'pure layer: no app/view/ui' }] }],
      'no-restricted-properties': ['error',
        { object: 'Math', property: 'random', message: 'use core/rng' },
        { object: 'Date', property: 'now', message: 'sim must be deterministic' }],
      'no-restricted-globals': ['error', 'window', 'document', 'performance'],
    },
  },
);
