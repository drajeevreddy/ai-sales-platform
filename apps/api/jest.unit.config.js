/** Unit tests: colocated *.spec.ts under src/. */
module.exports = {
  testEnvironment: "node",
  rootDir: "src",
  transform: {
    "^.+\\.ts$": ["ts-jest", { tsconfig: "tsconfig.json" }],
  },
  moduleNameMapper: {
    "^@platform/(.*)$": "<rootDir>/../../../packages/$1/src",
  },
  testRegex: ".*\\.spec\\.ts$",
};
