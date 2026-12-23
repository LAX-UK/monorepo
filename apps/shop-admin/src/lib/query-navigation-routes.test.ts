import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Staff lists page through `?cursor=`. A query-only navigation re-renders the page inside a
 * Suspense boundary that is already on screen; with the React build bundled in Next 15.5 that
 * transition can lose its retry and never commit in production, so "Next page" would change the
 * URL while the rows stay put. A `loading.tsx` anywhere above a list creates that boundary, so no
 * list has one.
 *
 * A list's loading screen is an in-page boundary instead, and it is keyed by the query
 * (`ListBoundary`): every filter, sort or page change mounts a fresh boundary, which shows its
 * fallback and then the rows, and no boundary stays on screen across the navigation to lose its
 * retry. `e2e/list-next-page.spec.ts` proves "Next page" shows the new page in a production
 * build; this file keeps the shape that proof depends on.
 */
describe("staff list routes", () => {
  const appDir = fileURLToPath(new URL("../app", import.meta.url));

  function pages(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return pages(path);
      return entry.name === "page.tsx" ? [path] : [];
    });
  }

  const queryNavigatedPages = pages(appDir).filter((page) =>
    readFileSync(page, "utf8").includes("searchParams"),
  );

  it("finds the paged lists", () => {
    expect(queryNavigatedPages.length).toBeGreaterThanOrEqual(10);
  });

  it.each(queryNavigatedPages.map((page) => relative(appDir, page)))(
    "keeps %s outside loading boundaries",
    (route) => {
      const page = join(appDir, route);
      for (let dir = dirname(page); dir.startsWith(appDir); dir = dirname(dir)) {
        expect(existsSync(join(dir, "loading.tsx")), relative(appDir, dir) || "app").toBe(false);
      }
    },
  );
});

describe("staff list pages that draw a loading screen", () => {
  const appDir = fileURLToPath(new URL("../app", import.meta.url));
  const listPages = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return listPages(path);
      return entry.name === "page.tsx" && readFileSync(path, "utf8").includes("<ListBoundary")
        ? [path]
        : [];
    });

  it("only boundary a list page through `ListBoundary`, which keys it by the query", () => {
    const boundary = readFileSync(
      fileURLToPath(new URL("../components/loading/list-boundary.tsx", import.meta.url)),
      "utf8",
    );
    expect(boundary).toMatch(/<Suspense key=\{listStateKey\(searchParams\)\}/);
    for (const page of listPages(appDir)) {
      const text = readFileSync(page, "utf8");
      // No bare `Suspense` of the page's own around the rows: it would stay on screen across a
      // query-only navigation.
      expect(text, relative(appDir, page)).not.toMatch(/<Suspense/);
      expect(text, relative(appDir, page)).toMatch(
        /<ListBoundary screen="\w+" searchParams=\{params\}>/,
      );
    }
  });

  it("covers every page that reads `searchParams` and pages by query", () => {
    const withBoundary = listPages(appDir).map((page) => relative(appDir, page));
    expect(withBoundary.length).toBe(20);
  });
});
