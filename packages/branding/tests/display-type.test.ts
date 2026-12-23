import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DISPLAY_TYPE_SCALE } from "../src/display-type.js";

const repoPath = (relative: string) =>
  fileURLToPath(new URL(`../../../${relative}`, import.meta.url));
const read = (relative: string) => readFileSync(repoPath(relative), "utf8");

const primitives = read("packages/branding/public/brand-primitives.css");
const STEPS = Object.entries(DISPLAY_TYPE_SCALE);

function declared(source: string, step: string): string | undefined {
  const match = source.match(new RegExp(`^\\s*--text-${step}\\s*:\\s*([^;]+);`, "m"));
  return match?.[1]?.replace(/\s+/g, " ").trim();
}

describe("display type tokens", () => {
  it.each(STEPS)("declares --text-%s once, with the shared value", (step, value) => {
    expect(declared(primitives, step)).toBe(value);
    const count = primitives.match(new RegExp(`^\\s*--text-${step}\\s*:`, "gm"))?.length;
    expect(count).toBe(1);
  });

  it("keeps every size fluid, between a phone minimum and a desktop maximum", () => {
    for (const [, value] of STEPS)
      expect(value).toMatch(/^clamp\(\d+(\.\d+)?rem, .+, \d+(\.\d+)?rem\)$/);
  });

  const appStyles = [
    "apps/web/src/app/globals.css",
    "apps/art/src/app/base.css",
    "apps/shop/src/app/base.css",
  ];

  it.each(appStyles)("%s does not declare the tokens again", (file) => {
    const source = read(file);
    for (const [step] of STEPS) expect(declared(source, step)).toBeUndefined();
  });

  it("no stylesheet under apps or packages redeclares them", () => {
    const offenders: string[] = [];
    const visit = (dir: string) => {
      for (const entry of readdirSync(repoPath(dir), { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name === ".next" || entry.name === "dist")
          continue;
        const next = `${dir}/${entry.name}`;
        if (entry.isDirectory()) visit(next);
        else if (
          entry.name.endsWith(".css") &&
          next !== "packages/branding/public/brand-primitives.css"
        ) {
          const source = read(next);
          if (STEPS.some(([step]) => declared(source, step) !== undefined)) offenders.push(next);
        }
      }
    };
    visit("apps");
    visit("packages");
    expect(offenders).toEqual([]);
  });
});
