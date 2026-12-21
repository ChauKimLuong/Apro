module.exports = {
  ...require('./jest-e2e.json'),
  testRegex: '\\.f02-spec\\.ts$',
  setupFiles: ['<rootDir>/f02-env.cjs'],
};
