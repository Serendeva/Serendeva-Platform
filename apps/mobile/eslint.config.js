// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'ios/*', 'android/*', '.expo/*'],
  },
  {
    // react-three-fiber scenes: JSX like <primitive object> and <directionalLight intensity>
    // describes three.js objects, not DOM elements, so this DOM-attribute rule does not apply.
    files: ['src/**/*Scene.tsx'],
    rules: {
      'react/no-unknown-property': 'off',
    },
  },
]);
