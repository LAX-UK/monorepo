import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The motion tokens (docs/design/motion.md, MO1) are defined once in lax-system.css, with the
 * staff durations under the staff kit scope. The older `--motion-duration-*` and `--motion-ease-*`
 * aliases in Bid, Shop and lax.art are retired: these checks keep the copies from drifting and
 * keep the old names from coming back.
 */
const read = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");
const system = read("../public/lax-system.css");
/** The token block itself, without the reduced-motion overrides that follow it. */
const systemRoot = system.slice(
  system.indexOf("[data-lax-scheme],\n:root {"),
  system.indexOf("\n}\n", system.indexOf("[data-lax-scheme],\n:root {")),
);
const staffTheme = read("../../staff-ui/src/theme.css");

/** Every `--name: value;` declaration whose name starts with `prefix`, comments removed. */
function declarations(source: string, prefix: string): Map<string, string> {
  const map = new Map<string, string>();
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of clean.matchAll(new RegExp(`(${prefix}[\\w-]*)\\s*:\\s*([^;]+);`, "g"))) {
    map.set(m[1] as string, (m[2] as string).replace(/\s+/g, " ").trim());
  }
  return map;
}

const PUBLIC = {
  "--lax-motion-press": "100ms",
  "--lax-motion-hover": "150ms",
  "--lax-motion-enter": "200ms",
  "--lax-motion-exit": "140ms",
  "--lax-motion-fade": "120ms",
  "--lax-motion-panel": "260ms",
  "--lax-motion-panel-exit": "180ms",
  "--lax-motion-lift": "300ms",
  "--lax-motion-page-out": "140ms",
  "--lax-motion-page-in": "200ms",
  "--lax-motion-morph": "360ms",
  "--lax-motion-media": "700ms",
  "--lax-motion-highlight": "1200ms",
  "--lax-motion-skeleton-delay": "150ms",
  "--lax-motion-pulse": "1600ms",
  "--lax-motion-settle": "320ms",
  "--lax-motion-reveal": "520ms",
  "--lax-motion-reveal-slow": "900ms",
  "--lax-ease-out": "cubic-bezier(0.2, 0, 0, 1)",
  "--lax-ease-in": "cubic-bezier(0.3, 0, 1, 1)",
  "--lax-ease-emphasize": "cubic-bezier(0.16, 1, 0.3, 1)",
  "--lax-ease-pulse": "cubic-bezier(0.4, 0, 0.6, 1)",
  "--lax-ease-decelerate": "cubic-bezier(0, 0, 0, 1)",
} as const;

const STAFF = {
  "--lax-motion-press": "0ms",
  "--lax-motion-hover": "100ms",
  "--lax-motion-enter": "150ms",
  "--lax-motion-exit": "100ms",
  "--lax-motion-fade": "100ms",
  "--lax-motion-panel": "200ms",
  "--lax-motion-panel-exit": "150ms",
  "--lax-motion-page-out": "100ms",
  "--lax-motion-page-in": "150ms",
  "--lax-motion-highlight": "2000ms",
} as const;

describe("LAX motion tokens", () => {
  const tokens = declarations(systemRoot, "--lax-(?:motion|ease)");

  it("defines exactly the public set", () => {
    expect(Object.fromEntries(tokens)).toEqual(PUBLIC);
  });

  it("gives the staff scope only shorter durations, never different easings", () => {
    const staff = declarations(staffTheme, "--lax-(?:motion|ease)");
    expect(Object.fromEntries(staff)).toEqual(STAFF);
    for (const [name, value] of staff) {
      // A tint's hold is not a movement: staff keep it longer (Q3), so it is the one exception.
      if (name === "--lax-motion-highlight") continue;
      expect(Number.parseInt(value, 10)).toBeLessThanOrEqual(
        Number.parseInt(PUBLIC[name as keyof typeof PUBLIC], 10),
      );
    }
  });
});

describe("reduced motion at token level (MO13)", () => {
  /** Kept under reduced motion: the fade MO13 allows, the skeleton timings, and the easings. */
  const KEPT = new Set(["--lax-motion-fade", "--lax-motion-skeleton-delay", "--lax-motion-pulse"]);
  const MOVEMENT = Object.keys(PUBLIC).filter(
    (name) => name.startsWith("--lax-motion-") && !KEPT.has(name),
  );
  const zeroed = Object.fromEntries(MOVEMENT.map((name) => [name, "0ms"]));

  function block(selector: string): string {
    const start = system.indexOf(selector);
    if (start < 0) throw new Error(`no block for ${selector}`);
    return system.slice(start, system.indexOf("}", start));
  }

  it("zeroes every movement duration when the device asks, unless the in-app switch allows motion", () => {
    const media = system.slice(system.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(media).toMatch(/^@media[^{]*\{\s*:root:not\(\[data-reduce-motion="force-allow"\]\),/);
    const rule = block(':root:not([data-reduce-motion="force-allow"]) [data-lax-scheme] {');
    expect(Object.fromEntries(declarations(rule, "--lax-"))).toEqual(zeroed);
  });

  it("zeroes them too when the in-app switch asks, whatever the device", () => {
    const rule = block(':root[data-reduce-motion="force-reduce"] [data-lax-scheme] {');
    expect(Object.fromEntries(declarations(rule, "--lax-"))).toEqual(zeroed);
  });

  it("keeps the fade, the skeleton timings and the easings", () => {
    for (const name of KEPT) expect(MOVEMENT).not.toContain(name);
    expect(MOVEMENT).toHaveLength(15);
  });
});

describe("declared once", () => {
  const root = fileURLToPath(new URL("../../..", import.meta.url));
  const SKIP = new Set(["node_modules", "dist", ".next", ".turbo", "coverage"]);
  const allowed = new Set([
    "packages/branding/public/lax-system.css",
    "packages/staff-ui/src/theme.css",
  ]);

  function cssFiles(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) cssFiles(full, out);
      else if (entry.name.endsWith(".css")) out.push(full);
    }
    return out;
  }

  it("declares --lax-motion-* and --lax-ease-* only in lax-system.css and the staff theme", () => {
    const offenders: string[] = [];
    for (const top of ["apps", "packages"]) {
      for (const file of cssFiles(join(root, top))) {
        const path = relative(root, file).split(sep).join("/");
        if (allowed.has(path)) continue;
        const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
        if (/(?<![\w-])--lax-(?:motion|ease)-[\w-]*\s*:/.test(text)) offenders.push(path);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("has no --motion-duration-* or --motion-ease-* alias left, declared or read", () => {
    const OLD_ALIAS = /--motion-(?:duration|ease)-/;
    const SOURCE = /\.(?:css|tsx?)$/;
    const offenders: string[] = [];
    function walk(dir: string) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (SKIP.has(entry.name)) continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (SOURCE.test(entry.name) && !entry.name.endsWith("lax-motion.test.ts")) {
          if (OLD_ALIAS.test(readFileSync(full, "utf8"))) {
            offenders.push(relative(root, full).split(sep).join("/"));
          }
        }
      }
    }
    for (const top of ["apps", "packages"]) walk(join(root, top));
    expect(offenders).toEqual([]);
  });
});
