const base = require('./jest.config.cjs');

module.exports = {
  ...base,
  testMatch: ['**/integration/**/*.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  testTimeout: 60000,
};
