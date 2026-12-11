import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");

/** Every `--name: value;` declaration in `source`, comments removed. */
function declarations(source: string): Map<string, string> {
  const map = new Map<string, string>();
  const bare = source.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of bare.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    map.set(m[1] as string, (m[2] as string).trim());
  }
  return map;
}

const system = declarations(read("../public/lax-system.css"));
const tailwindTheme = declarations(read("../../ui/src/lax/theme.css"));

const BREAKPOINTS = { sm: "40rem", md: "48rem", lg: "64rem", xl: "80rem" } as const;
const LAYERS = {
  base: "0",
  raised: "10",
  sticky: "40",
  chrome: "50",
  overlay: "60",
  floating: "70",
  toast: "80",
} as const;

describe("breakpoints", () => {
  it.each(Object.entries(BREAKPOINTS))("%s is %s in the LAX system", (name, value) => {
    expect(system.get(`--lax-bp-${name}`)).toBe(value);
  });

  it.each(Object.entries(BREAKPOINTS))("Tailwind reads the same %s value", (name, value) => {
    expect(tailwindTheme.get(`--breakpoint-${name}`)).toBe(value);
  });
});

describe("stacking layers", () => {
  it.each(Object.entries(LAYERS))("%s is %s", (name, value) => {
    expect(system.get(`--lax-z-${name}`)).toBe(value);
  });

  it("orders the layers from the page up to the toast", () => {
    const order = Object.keys(LAYERS).map((name) => Number(system.get(`--lax-z-${name}`)));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });
});
