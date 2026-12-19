const os = require('os');
const path = require('path');

// Never more than 4 workers. Jest starts one per core minus one, and these suites render the whole app: on a
// many-core machine that many at once (plus Turbo running other workspaces) starved each other, and 11
// suites failed with "Exceeded timeout of 5000 ms" although each passes alone. The same cap, for the
// same reason, is in apps/api/vitest.config.ts. A small CI runner gets fewer than 4.
const MAX_WORKERS = Math.max(1, Math.min(4, os.availableParallelism() - 1));

// Jest does not follow the "react-native" export condition, which points the icon files at
// ES modules it cannot load; their CommonJS builds sit beside the package's main file.
const lucideCjs = path.dirname(require.resolve('lucide-react-native'));

module.exports = {
  preset: 'jest-expo',
  maxWorkers: MAX_WORKERS,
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
