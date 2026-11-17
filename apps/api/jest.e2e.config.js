/** Integration/e2e tests against the real test database (ai_sales_test).
 *  Requires: docker compose up + `pnpm db:test:setup` (run by root test:e2e script). */

module.exports = {
  testEnvironment: "node",
  rootDir: ".",
  transform: {
    "^.+\\.ts$": ["ts-jest", { tsconfig: "tsconfig.json" }],
  },
  moduleNameMapper: {
    "^@platform/(.*)$": "<rootDir>/../../packages/$1/src",
  },
  testRegex: "test/.*\\.e2e-spec\\.ts$",
  testTimeout: 30000,
  globalSetup: "<rootDir>/test/global-setup.js",
  // Prisma needs to resolve @prisma/client from packages/db's node_modules.
  transformIgnorePatterns: ["/node_modules/"],
};
