const base = require('./base.js');
const reactHooks = require('eslint-plugin-react-hooks');
const globals = require('globals');

/** React / React Native flat ESLint config: base + hooks rules + browser globals. */
module.exports = [
  ...base,
  {
    files: ['**/*.{ts,tsx,jsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
];
