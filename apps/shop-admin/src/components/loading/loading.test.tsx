import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { LIST_SCREENS } from "@/lib/list-screens";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ListLoading } from "./list-loading";
import { RecordLoading } from "./record-loading";

const here = path.dirname(new URL(import.meta.url).pathname);
const app = path.resolve(here, "..", "..", "app", "(staff)");

describe("ListLoading", () => {
  it("shows the page's title and description over one busy table", () => {
    const html = renderToStaticMarkup(<ListLoading screen="artists" />);
    expect(html).toContain(">Artists</h1>");
    expect(html).toContain(LIST_SCREENS.artists.description);
    expect(html).toContain('aria-label="Artists, loading"');
    expect(html).not.toContain("Loading…");
  });

  it("draws the checkbox column, summary strip and action a list has, and none it has not", () => {
    const orders = renderToStaticMarkup(<ListLoading screen="orders" />);
    expect(orders).toContain("data-staff-select-cell");
    expect(orders).toContain("Orders summary, loading");
    const clients = renderToStaticMarkup(<ListLoading screen="clients" />);
    expect(clients).not.toContain("data-staff-select-cell");
    expect(clients).not.toContain("summary, loading");
    expect(renderToStaticMarkup(<ListLoading screen="artists" />)).toContain("New artist");
    expect(clients).not.toContain("h-lax-control-md");
  });

  it("draws compact rows for a compact list and comfortable ones for the rest", () => {
    expect(renderToStaticMarkup(<ListLoading screen="artists" />)).toContain('class="h-9 border-b');
    expect(renderToStaticMarkup(<ListLoading screen="clients" />)).toContain(
      'class="h-11 border-b',
    );
  });

  it("gives each column its header, width, alignment and breakpoint", () => {
    const html = renderToStaticMarkup(<ListLoading screen="artworks" />);
    expect(html).toContain(">Edition price</th>");
    expect(html).toContain("width:136px");
    expect(html).toContain("text-right");
    expect(html).toContain("hidden xl:table-cell");
  });
});

describe("RecordLoading", () => {
  it("shows no record name: its title is a bar", () => {
    const html = renderToStaticMarkup(<RecordLoading />);
    expect(html).not.toContain("<h1");
    expect(html).toContain("lax-skeleton");
    expect(html).toContain("xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]");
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
  const pages = files(app, (name) => name === "page.tsx").filter((file) =>
    readFileSync(file, "utf8").includes("@/components/loading/"),
  );
  // What a loading screen may import: the staff kit's `server` entry (which reaches no client
  // module) and this app's own screens. Next adds every client module a server import graph
  // reaches to the route's script, so the `@auction/staff-ui` entry, which re-exports the whole
  // kit, is out, whatever is taken from it.
  const ALLOWED = ["@auction/staff-ui/server", "@/lib/list-screens", "@/components/loading/"];
  const screens = readdirSync(here)
    .filter((name) => /\.tsx$/.test(name) && !/\.test\./.test(name))
    .map((name) => path.join(here, name));
  const rel = (file: string) => path.relative(path.resolve(here, "..", ".."), file);

  it("has the screens it should", () => {
    expect(pages.length).toBeGreaterThanOrEqual(36);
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
  // component (MO14: route JS never grows), so a page draws its screen as the fallback of its own
  // `Suspense` and awaits nothing before it: its body is an async component under the boundary.
  it.each(pages.map((file) => [rel(file), file]))(
    "%s draws its screen as a Suspense fallback and awaits nothing before it",
    (_name, file) => {
      const text = readFileSync(file as string, "utf8");
      expect(text).toMatch(/<Suspense fallback=\{<(List|Record)Loading/);
      const page = /export default (async )?function \w+\(/.exec(text);
      expect(page?.[1], "the page itself must not be async").toBeUndefined();
      expect(text).toMatch(/\n(export )?async function \w+Body\(/);
      expect(existsSync(path.join(path.dirname(file as string), "loading.tsx"))).toBe(false);
    },
  );
});
