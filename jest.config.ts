export default {
  preset: 'ts-jest',
  testEnvironment: 'node',
  globalSetup: '<rootDir>/src/__tests__/global-setup.ts',
  setupFiles: ['<rootDir>/src/__tests__/setup-env.ts'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  forceExit: true,
  maxWorkers: 1,
};
