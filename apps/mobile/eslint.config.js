// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

/** A colour written out in code: `#RRGGBB` or `rgb(a)(...)`. Feature code uses tokens (AGENTS/DESIGN_SYSTEM.md §0.1). */
const COLOUR_LITERAL = 'Literal[value=/^(#[0-9a-fA-F]{3,8}|rgba?\\(.*)$/]';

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
  {
    // AGENTS/AGENT_GUIDELINES.md §2.2: never `any`, never the non-null `!` (tests included).
    files: ['src/**/*.{ts,tsx}', '__tests__/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
    },
  },
  {
    // AGENTS/AGENT_GUIDELINES.md §2.2: explicit return types on public functions. Older code has
    // gaps, so this is a ratchet: it warns, and `pnpm lint` fails if the warning count ever rises
    // above `--max-warnings` in package.json. Lower that number whenever you fix some.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/explicit-module-boundary-types': 'warn',
    },
  },
  {
    // AGENTS/DESIGN_SYSTEM.md §0.1: no hardcoded colours in feature or core code; use tokens.
    // Tokens themselves, the design-system components and tests are where raw values may live.
    files: ['src/features/**/*.{ts,tsx}', 'src/core/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: COLOUR_LITERAL,
          message:
            'Use a colour token from the design system (AGENTS/DESIGN_SYSTEM.md §0.1). A real exception needs a `// design-exception: <reason>` comment and a mention in the PR.',
        },
      ],
    },
  },
]);
