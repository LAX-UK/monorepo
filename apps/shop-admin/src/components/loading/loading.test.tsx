import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecordLoading } from "./record-loading";

const here = path.dirname(new URL(import.meta.url).pathname);
const app = path.resolve(here, "..", "..", "app", "(staff)");

describe("RecordLoading", () => {
  it("shows no record name: its title is a bar", () => {
    const html = renderToStaticMarkup(<RecordLoading />);
    expect(html).not.toContain("<h1");
    expect(html).toContain("lax-skeleton");
    expect(html).toContain("xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]");
  });

  it("sets the fixed 360px rail the order and lead pages set", () => {
    const html = renderToStaticMarkup(<RecordLoading railWidth="360px" />);
    expect(html).toContain("xl:grid-cols-[minmax(0,1fr)_360px]");
    expect(html).not.toContain("xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]");
  });

  it("drops the rail, and adds the summary card, when the page says so", () => {
    expect(renderToStaticMarkup(<RecordLoading withRail={false} />)).not.toContain(
      "xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]",
    );
    const summary = renderToStaticMarkup(<RecordLoading withSummary />);
    expect(summary.split("lg:grid-cols-2").length).toBeGreaterThan(1);
  });
});

describe("loading screens stay server only, and cost no route JavaScript", () => {
  const files = (dir: string, match: (name: string) => boolean): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return files(full, match);
      return match(name) ? [full] : [];
    });
  // What a loading screen may import: the staff kit's `server` entry (which reaches no client
  // module) and this app's own screens. Next adds every client module a server import graph
  // reaches to the route's script, so the `@auction/staff-ui` entry, which re-exports the whole
  // kit, is out, whatever is taken from it.
  const ALLOWED = ["@auction/staff-ui/server", "@/components/loading/"];
  const screens = readdirSync(here)
    .filter((name) => /\.tsx$/.test(name) && !/\.test\./.test(name))
    .map((name) => path.join(here, name));
  const pages = files(app, (name) => name === "page.tsx").filter((file) =>
    readFileSync(file, "utf8").includes("@/components/loading/"),
  );
  const rel = (file: string) => path.relative(path.resolve(here, "..", ".."), file);

  it("has the screens it should", () => {
    expect(pages.length).toBeGreaterThanOrEqual(8);
  });

  it.each(screens.map((file) => [rel(file), file]))(
    "%s has no client directive, effect, link status or kit client import",
    (_name, file) => {
      const text = readFileSync(file as string, "utf8");
      expect(text).not.toMatch(/["']use client["']/);
      expect(text).not.toMatch(/useLinkStatus|useEffect|useState|usePathname|ProgressBar/);
      for (const match of text.matchAll(/from "([^"]+)"/g)) {
        const from = match[1] as string;
        expect(
          ALLOWED.some((ok) => from.startsWith(ok)),
          `${from} in ${file}`,
        ).toBe(true);
      }
    },
  );

  // A `loading.tsx` adds a client entry to its route's start-up scripts even when it is a server
  // component (MO14: route JS never grows), so a record page draws its screen as the fallback of
  // its own `Suspense` and awaits nothing before it: its work is an async body under the boundary.
  it.each(pages.map((file) => [rel(file), file]))(
    "%s draws its screen as a Suspense fallback and awaits nothing before it",
    (_name, file) => {
      const text = readFileSync(file as string, "utf8");
      expect(text).toMatch(/<Suspense fallback=\{<RecordLoading/);
      const page = /export default (async )?function \w+\(/.exec(text);
      expect(page?.[1], "the page itself must not be async").toBeUndefined();
      expect(text).toMatch(/\nasync function \w+Body\(/);
      expect(existsSync(path.join(path.dirname(file as string), "loading.tsx"))).toBe(false);
    },
  );
});
