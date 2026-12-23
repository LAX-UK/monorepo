import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Every toast in Bid web and Bid admin goes through `notify`, so all of them get the kit durations
 * and keep their Undo. Only the bridge that loads the library on the first toast may name it.
 */
const SRC_ROOT = resolve(__dirname, "../..");
const ALLOWED = new Set(["lib/ui/toast-bridge.ts"]);
const SONNER_IMPORT = /from\s+["']sonner["']|import\(\s*["']sonner["']\s*\)/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(tsx?|mts|mjs|jsx?)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });
}

describe("sonner imports", () => {
  it("are made only by the toast bridge", () => {
    const offenders = sourceFiles(SRC_ROOT)
      .map((file) => relative(SRC_ROOT, file).split("\\").join("/"))
      .filter((rel) => !ALLOWED.has(rel))
      .filter((rel) => SONNER_IMPORT.test(readFileSync(join(SRC_ROOT, rel), "utf8")));
    expect(offenders).toEqual([]);
  });
});
