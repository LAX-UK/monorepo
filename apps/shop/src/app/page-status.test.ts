import { existsSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * A `loading.tsx` above a page starts the response streaming with 200 before the page can call
 * `notFound()`, so a missing record would answer 200 with a "not found" body (a soft 404). Public
 * slug routes therefore render outside every loading boundary, as lax.art's do (CSW-44).
 *
 * The signed-in account area is left out: its pages are private and never indexed, and its order
 * page keeps its skeleton.
 */
const PRIVATE_SEGMENTS = ["account"] as const;

const appDir = fileURLToPath(new URL(".", import.meta.url));

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pages(path);
    return entry.name === "page.tsx" ? [path] : [];
  });
}

function isPrivate(page: string): boolean {
  const [first] = relative(appDir, page).split(sep);
  return PRIVATE_SEGMENTS.some((segment) => segment === first);
}

describe("public slug routes", () => {
  const slugPages = pages(appDir).filter(
    (page) => relative(appDir, page).includes("[") && !isPrivate(page),
  );

  it("are found", () => {
    const routes = slugPages.map((page) => relative(appDir, dirname(page)).split(sep).join("/"));
    expect(routes).toEqual(expect.arrayContaining(["artists/[slug]", "artworks/[slug]"]));
  });

  it("render outside every loading.tsx boundary so missing records answer 404", () => {
    for (const page of slugPages) {
      for (let dir = dirname(page); dir.startsWith(appDir); dir = dirname(dir)) {
        expect(existsSync(join(dir, "loading.tsx")), relative(appDir, page)).toBe(false);
      }
    }
  });
});
