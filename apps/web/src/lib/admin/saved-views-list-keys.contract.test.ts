import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ADMIN_SAVED_VIEW_LIST_KEYS } from "@auction/validators";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("saved view list keys", () => {
  it("every key a list page saves views under is one the API accepts", () => {
    const used = new Set<string>();
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/createSavedViewsPort\(\s*"([^"]+)"/g)) {
        if (match[1]) used.add(match[1]);
      }
    }
    expect(used.size).toBeGreaterThan(0);
    for (const key of used) {
      expect(ADMIN_SAVED_VIEW_LIST_KEYS as readonly string[]).toContain(key);
    }
  });
});
