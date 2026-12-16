module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testMatch: ['**/*.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/', '[/\\\\]test[/\\\\]integration[/\\\\]'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.json', diagnostics: true }],
  },
  clearMocks: true,
  restoreMocks: true,
  testTimeout: 10000,
};
