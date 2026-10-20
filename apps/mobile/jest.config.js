module.exports = {
  preset: 'jest-expo',
  setupFiles: ['react-native-gesture-handler/jestSetup'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  // Forget recorded calls between tests; mock implementations (e.g. the keychain) stay.
  clearMocks: true,
  // The first test in a file pays for loading and transforming the whole app (a file took ~150 s on a
  // CI runner), so Jest's 5 s default made `wardrobe.test.tsx` time out at random.
  testTimeout: 30_000,
  // Shared test utilities live next to the tests but are not suites themselves.
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/__tests__/helpers/'],
};
