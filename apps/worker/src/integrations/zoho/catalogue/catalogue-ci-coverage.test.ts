import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * The catalogue's Postgres tests need MIGRATION_TEST_DATABASE_URL and DATABASE_URL_WORKER, which
 * only CI's worker-role-contract job sets; a file missing from that job's list is skipped silently
 * (review of PR #1694, finding 10). Every one of them must be named there.
 */

const here = dirname(fileURLToPath(import.meta.url));
const workerRoot = join(here, "..", "..", "..", "..");
const ci = readFileSync(join(workerRoot, "..", "..", ".github", "workflows", "ci.yml"), "utf8");

function integrationTests(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return integrationTests(path);
    return entry.name.endsWith(".integration.test.ts") ? [relative(workerRoot, path)] : [];
  });
}

describe("catalogue Postgres tests in CI", () => {
  it("names every catalogue integration test in the worker-role-contract job", () => {
    const start = ci.indexOf("\n  worker-role-contract:");
    expect(start).toBeGreaterThan(0);
    const rest = ci.slice(start + 1);
    const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
    const job = next < 0 ? rest : rest.slice(0, next + 1);
    const files = integrationTests(here);
    expect(files).toContain("src/integrations/zoho/catalogue/bid-items.integration.test.ts");
    for (const file of files) expect(job, `${file} is not run in CI`).toContain(file);
  });
});
