/**
 * Normalizes the Next.js-generated next-env.d.ts so it passes the repo-root
 * ESLint config (`@typescript-eslint/triple-slash-reference` forbids
 * `/// <reference path=...>` in .ts files, and the root lint runs
 * `eslint apps packages --ext .ts`).
 *
 * `import "./.next/types/routes.d.ts"` is type-equivalent here: routes.d.ts
 * only contains `declare global { ... }` blocks, which still augment the
 * global scope when the file is pulled in as a module dependency.
 *
 * Next.js rewrites next-env.d.ts on every `next build` / `next dev`, so this
 * runs as a post-build step (see package.json).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const file = join(import.meta.dirname, "..", "next-env.d.ts");
const original = readFileSync(file, "utf8");
const updated = original.replace(
  /^\/\/\/ <reference path="(.+)" \/>$/m,
  'import "$1";',
);
if (updated !== original) {
  writeFileSync(file, updated);
  console.log("normalized next-env.d.ts (triple-slash path reference → import)");
}
