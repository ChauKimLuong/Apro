module.exports = {
  ...require('./jest-e2e.json'),
  testRegex: '\\.f03-spec\\.ts$',
  setupFiles: ['<rootDir>/f03-env.cjs'],
};
