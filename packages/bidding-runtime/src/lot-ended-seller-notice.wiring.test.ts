import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function sourceFiles(dir: string, found: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === ".next") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, found);
    else if (path.endsWith(".ts") && !/\.(test|integration\.test)\.ts$/.test(path))
      found.push(path);
  }
  return found;
}

describe("the seller notice is never skipped in production wiring", () => {
  it("uses the explicit no-op stager only in tests", () => {
    const users: string[] = [];
    for (const group of ["apps", "packages"]) {
      for (const pkg of readdirSync(join(repoRoot, group))) {
        const src = join(repoRoot, group, pkg, "src");
        try {
          if (!statSync(src).isDirectory()) continue;
        } catch {
          continue;
        }
        for (const file of sourceFiles(src)) {
          const rel = relative(repoRoot, file);
          // The definition and the package export are where the no-op is declared.
          if (rel.endsWith("packages/bidding-runtime/src/lot-ended-seller-notice.stager.ts")) {
            continue;
          }
          if (rel.endsWith("packages/bidding-runtime/src/index.ts")) continue;
          // Test helpers live in non-test files by convention (`*.test-helpers.ts`, `testing/`).
          if (/\.test-helpers\.ts$|\/testing\//.test(rel)) continue;
          if (readFileSync(file, "utf8").includes("NO_LOT_ENDED_SELLER_NOTICE")) users.push(rel);
        }
      }
    }
    expect(users).toEqual([]);
  });
});
