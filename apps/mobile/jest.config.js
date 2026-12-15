const path = require('path');

// Jest does not follow the "react-native" export condition, which points the icon files at
// ES modules it cannot load; their CommonJS builds sit beside the package's main file.
const lucideCjs = path.dirname(require.resolve('lucide-react-native'));

module.exports = {
  preset: 'jest-expo',
  moduleNameMapper: {
    '^lucide-react-native/icons/(.*)$': `${lucideCjs}/icons/$1.js`,
  },
  setupFiles: ['react-native-gesture-handler/jestSetup'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  // Forget recorded calls between tests; mock implementations (e.g. the keychain) stay.
  clearMocks: true,
  // Only for `pnpm --filter @serendeva/mobile test:coverage`: count every source file, tested or not.
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
  coverageReporters: ['text-summary', 'html'],
  // Shared test utilities live next to the tests but are not suites themselves.
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/__tests__/helpers/'],
};
