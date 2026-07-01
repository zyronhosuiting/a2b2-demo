/**
 * Jest config for the validation unit tests. ts-jest compiles the TypeScript
 * tests to CommonJS. The project tsconfig uses `moduleResolution: "bundler"`
 * (for Next), which is invalid with a CommonJS module target, so both are
 * overridden here for the test compile only.
 *
 * @type {import('ts-jest').JestConfigWithTsJest}
 */
module.exports = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      { tsconfig: { module: 'CommonJS', moduleResolution: 'node', verbatimModuleSyntax: false } },
    ],
  },
}
