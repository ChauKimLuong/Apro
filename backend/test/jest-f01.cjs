module.exports = {
  ...require('./jest-e2e.json'),
  testRegex: '\\.f01-db-spec\\.ts$',
  setupFiles: ['<rootDir>/f01-env.cjs'],
};
