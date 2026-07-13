const react = require('./react.js');
const nextPlugin = require('@next/eslint-plugin-next');

/** Next.js flat ESLint config: React config + Next core-web-vitals rules. */
module.exports = [
  ...react,
  {
    plugins: { '@next/next': nextPlugin },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
    },
  },
];
