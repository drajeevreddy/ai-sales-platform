// @ts-check
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/.next/**",
      "**/coverage/**",
      "packages/db/prisma/migrations/**",
    ],
  },
  tseslint.configs.recommended,
  {
    // Plain Node scripts (jest configs, global setup) legitimately use require().
    files: ["**/*.config.js", "**/test/**/*.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      // NOTE: no consistent-type-imports rule — it breaks NestJS dependency
      // injection, which relies on value imports for design:paramtypes metadata.
    },
  },
  prettier,
);
