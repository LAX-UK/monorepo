import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LIST_SCREENS } from "./list-screens";

const here = path.dirname(new URL(import.meta.url).pathname);
const src = path.resolve(here, "..");
const components = path.join(src, "components");
const app = path.join(src, "app", "(staff)");

/**
 * What a list component declares: its first `ListPage` title, and each column in order, less the
 * columns it hides until a person turns them on (`defaultHiddenColumns`), which the loading table
 * does not draw either.
 */
function declared(file: string) {
  const text = readFileSync(path.join(components, file), "utf8");
  const page = text.slice(text.indexOf("<ListPage<"));
  const title = /title="([^"]*)"/.exec(page)?.[1];
  const columns: Array<{
    id?: string;
    header: string;
    width?: string;
    numeric?: true;
    hideBelow?: string;
  }> = [];
  let current: (typeof columns)[number] | undefined;
  let lastId: string | undefined;
  for (const line of text.split("\n")) {
    const id = /^\s+id: "([^"]*)",/.exec(line);
    if (id) lastId = id[1];
    const header = /^\s+header: "([^"]*)",/.exec(line);
    if (header) {
      current = { header: header[1] as string, ...(lastId ? { id: lastId } : {}) };
      columns.push(current);
    } else if (current && /^\s+cell:/.test(line)) {
      current = undefined;
    } else if (current) {
      const width = /^\s+width: "([^"]*)",/.exec(line);
      if (width) current.width = width[1] as string;
      if (/^\s+numeric: true,/.test(line)) current.numeric = true;
      const hide = /^\s+hideBelow: "([^"]*)",/.exec(line);
      if (hide) current.hideBelow = hide[1] as string;
    }
  }
  const named = /defaultHiddenColumns:\s*(\[[^\]]*\]|[A-Z_]+)/.exec(text)?.[1];
  const list = named?.startsWith("[")
    ? named
    : named
      ? new RegExp(`const ${named} = (\\[[^\\]]*\\])`).exec(text)?.[1]
      : undefined;
  const hidden: string[] = list ? [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1] as string) : [];
  const shown = columns
    .filter((column) => !(column.id && hidden.includes(column.id)))
    .map(({ id: _id, ...rest }) => rest);
  return { text, title, columns: shown };
}

const normalise = (column: unknown) => (typeof column === "string" ? { header: column } : column);

describe("LAX Admin list loading screens", () => {
  for (const [id, screen] of Object.entries(LIST_SCREENS)) {
    it(`${id} copies its list's title, description and columns`, () => {
      const real = declared(screen.source);
      expect(screen.title).toBe(real.title);
      // The description is written as one string, or as one of two the page picks between.
      expect(real.text).toContain(`"${screen.description}"`);
      const mine = screen.columns
        .map(normalise)
        .filter((column) => (column as { header: string }).header !== "Actions");
      expect(mine).toEqual(real.columns);
      // Every list but Staff ends in the row menu `ListPage` adds.
      const last = screen.columns.at(-1) as { header?: string } | undefined;
      expect(last?.header === "Actions").toBe(
        real.text.includes("rowActions: {") || real.text.includes("rowActions:"),
      );
    });

    it(`${id} has a summary and checkbox column only where its list does`, () => {
      const real = declared(screen.source);
      expect("selectable" in screen).toBe(real.text.includes("selectedIds:"));
      expect("metrics" in screen).toBe(
        real.text.includes("metrics: {") || real.text.includes("releaseAlertMetricStrip("),
      );
      expect("action" in screen).toBe(real.text.includes("primaryAction"));
      // ListPage's rows are compact unless the list sets comfortable.
      expect("density" in screen).toBe(!real.text.includes('defaultDensity: "comfortable"'));
    });
  }
});

describe("LAX Admin loading files", () => {
  const pages = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return pages(full);
      return name === "loading.tsx" ? [full] : [];
    });

  it("are server components: no client directive, no link status, no route progress", () => {
    const files = [...pages(app), ...pages(path.join(components, "loading"))];
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/["']use client["']/);
      expect(text, file).not.toMatch(/useLinkStatus|useEffect|useState|Progress/);
    }
  });

  it("every list screen is used by a loading file, and every loading file names a real screen", () => {
    const used = new Set<string>();
    for (const file of pages(app)) {
      const match = /<ListLoading screen="(\w+)"/.exec(readFileSync(file, "utf8"));
      if (match) used.add(match[1] as string);
    }
    expect([...used].sort()).toEqual(Object.keys(LIST_SCREENS).sort());
  });
});
