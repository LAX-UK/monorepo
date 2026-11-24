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

// No trailing separator, so the walk up from a page reaches the app root itself, whose
// `loading.tsx` would wrap every route.
const appDir = dirname(fileURLToPath(import.meta.url));

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pages(path);
    return entry.name === "page.tsx" ? [path] : [];
  });
}

/**
 * Every directory from the page's own up to and including the app root that holds a
 * `loading.tsx`. `exists` is swappable so the walk itself can be tested.
 */
function loadingBoundaries(page: string, exists: (path: string) => boolean = existsSync): string[] {
  const found: string[] = [];
  for (let dir = dirname(page); ; dir = dirname(dir)) {
    if (exists(join(dir, "loading.tsx"))) found.push(relative(appDir, dir) || ".");
    if (dir === appDir || !dir.startsWith(`${appDir}${sep}`)) break;
  }
  return found;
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
    expect(routes).toEqual(
      expect.arrayContaining([
        "artists/[slug]",
        "artworks/[slug]",
        "merchandise/[slug]",
        "categories/[slug]",
      ]),
    );
  });

  it("render outside every loading.tsx boundary so missing records answer 404", () => {
    for (const page of slugPages) {
      expect(loadingBoundaries(page), relative(appDir, page)).toEqual([]);
    }
  });

  it("checks every level up to and including the app root's loading.tsx", () => {
    const page = join(appDir, "artists", "[slug]", "page.tsx");
    const at = (...dirs: string[]) => {
      const files = new Set(dirs.map((d) => join(appDir, d, "loading.tsx")));
      return (path: string) => files.has(path);
    };
    expect(loadingBoundaries(page, at("."))).toEqual(["."]);
    expect(loadingBoundaries(page, at("artists"))).toEqual(["artists"]);
    expect(loadingBoundaries(page, at("artists/[slug]"))).toEqual(["artists/[slug]"]);
    expect(loadingBoundaries(page, at("artworks"))).toEqual([]);
    // Nothing above the app directory counts.
    expect(loadingBoundaries(page, at(".."))).toEqual([]);
  });
});
