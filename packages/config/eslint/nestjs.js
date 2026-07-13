const base = require('./base.js');
const globals = require('globals');

/** NestJS flat ESLint config: base + Node globals + decorator-friendly relaxations. */
module.exports = [
  ...base,
  {
    languageOptions: {
      globals: { ...globals.node },
      sourceType: 'module',
    },
    rules: {
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-extraneous-class': 'off',
    },
  },
];
