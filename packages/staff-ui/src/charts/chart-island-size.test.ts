import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const BUDGET_BYTES = 3 * 1024;

/**
 * The island ships to every page with a chart, so its size is a budget: minified and gzipped it
 * must stay within 3 kB. Measured in a plain Node process, because esbuild will not run inside
 * the test DOM.
 */
const MEASURE = `
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { transformWithEsbuild } from "vite";
const source = readFileSync(process.argv[1], "utf8");
const { code } = await transformWithEsbuild(source, "chart-island-core.ts", {
  minify: true,
  format: "esm",
  target: "es2020",
});
process.stdout.write(String(gzipSync(code, { level: 9 }).length));
`;

describe("chart island size", () => {
  it("is at most 3 kB gzipped once minified", () => {
    const file = join(process.cwd(), "src/charts/chart-island-core.ts");
    const gzipped = Number(
      execFileSync(process.execPath, ["--input-type=module", "-e", MEASURE, file], {
        cwd: process.cwd(),
        encoding: "utf8",
      }),
    );
    expect(gzipped).toBeGreaterThan(500);
    expect(gzipped).toBeLessThanOrEqual(BUDGET_BYTES);
  });
});
