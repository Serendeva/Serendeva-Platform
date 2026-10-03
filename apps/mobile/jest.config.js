module.exports = {
  preset: 'jest-expo',
  setupFiles: ['react-native-gesture-handler/jestSetup'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  // Shared test utilities live next to the tests but are not suites themselves.
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/__tests__/helpers/'],
};
