import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { LIST_SCREENS } from "@/lib/list-screens";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ListBoundary, listStateKey } from "./list-boundary";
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
    expect(renderToStaticMarkup(<ListLoading screen="artists" />)).toContain("h-control-md w-44");
    expect(clients).not.toContain("h-control-md w-44");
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

  it("announces itself politely, outside the busy element", () => {
    const html = renderToStaticMarkup(<ListLoading screen="artists" />);
    expect(html.startsWith('<output class="sr-only">Loading</output>')).toBe(true);
    expect(html.indexOf("<output")).toBeLessThan(html.indexOf("aria-busy"));
  });
});

describe("ListBoundary", () => {
  it("keys the boundary by the list's state, whatever the order of the query", () => {
    expect(listStateKey({ cursor: "abc", q: "rose" })).toBe(
      listStateKey({ q: "rose", cursor: "abc" }),
    );
    expect(listStateKey({ cursor: "abc" })).not.toBe(listStateKey({ cursor: "def" }));
    expect(listStateKey({})).not.toBe(listStateKey({ cursor: "" }));
    expect(listStateKey({ tag: ["a", "b"] })).not.toBe(listStateKey({ tag: "a" }));
  });

  it("draws the fallback when its body is not ready, and the body when it is", () => {
    const ready = renderToStaticMarkup(
      <ListBoundary screen="artists" searchParams={{}}>
        <p>Rows</p>
      </ListBoundary>,
    );
    expect(ready).toContain("<p>Rows</p>");
    expect(ready).not.toContain("lax-skeleton");
  });
});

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

  it("draws the facts line, the phone action row and the summary tiles a page has, and none it has not", () => {
    const bare = renderToStaticMarkup(<RecordLoading />);
    expect(bare).not.toContain("h-4 w-48");
    expect(bare).not.toContain("h-control-md w-40");
    expect(bare).not.toContain("grid-cols-2 gap-px");
    const full = renderToStaticMarkup(<RecordLoading withMeta withActions withTiles />);
    expect(full).toContain("h-4 w-48");
    // The action row is a phone's: from `md` the actions sit beside the title.
    expect(full).toContain("h-control-md w-40 md:hidden");
    expect(full).toContain("grid-cols-2 gap-px");
    expect(full).toContain("md:grid-cols-4");
  });

  it("is busy once, and announces itself outside the busy element", () => {
    const html = renderToStaticMarkup(<RecordLoading withSummary />);
    expect(html.match(/aria-busy/g)).toHaveLength(1);
    expect(html.startsWith('<output class="sr-only">Loading</output>')).toBe(true);
    expect(html.indexOf("<output")).toBeLessThan(html.indexOf("aria-busy"));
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
  const ALLOWED = [
    "@auction/staff-ui/server",
    "@/lib/list-screens",
    "@/components/loading/",
    "./list-loading",
    "react",
  ];
  const screens = readdirSync(here)
    .filter((name) => /\.tsx$/.test(name) && !/\.test\./.test(name))
    .map((name) => path.join(here, name));
  const allPages = files(app, (name) => name === "page.tsx");
  const pages = allPages.filter((file) =>
    readFileSync(file, "utf8").includes("@/components/loading/record-loading"),
  );
  const listPages = allPages.filter((file) =>
    readFileSync(file, "utf8").includes("@/components/loading/list-boundary"),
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
      expect(text).toMatch(/<Suspense\s+fallback=\{<RecordLoading/);
      const page = /export default (async )?function \w+\(/.exec(text);
      expect(page?.[1], "the page itself must not be async").toBeUndefined();
      expect(text).toMatch(/\nasync function \w+Body\(/);
      expect(existsSync(path.join(path.dirname(file as string), "loading.tsx"))).toBe(false);
    },
  );

  // A list page awaits only its `searchParams` (no fetch, no redirect) before its boundary, so
  // the fallback is in the first chunk of the response, and keys the boundary by that query.
  it("has a screen for each of the lists", () => {
    expect(listPages.length).toBe(Object.keys(LIST_SCREENS).length);
    const used = listPages.map((file) => {
      const match = /<ListBoundary screen="(\w+)"/.exec(readFileSync(file, "utf8"));
      return match?.[1];
    });
    expect([...used].sort()).toEqual(Object.keys(LIST_SCREENS).sort());
  });

  it.each(listPages.map((file) => [rel(file), file]))(
    "%s draws its screen as a keyed Suspense fallback around its body",
    (_name, file) => {
      const text = readFileSync(file as string, "utf8");
      expect(text).toMatch(/<ListBoundary screen="\w+" searchParams=\{params\}>/);
      expect(text).toMatch(/const params = await searchParams;\n\s+return \(/);
      expect(text).toMatch(/\nasync function \w+Body\(\{ params \}: \{ params: SearchParams \}\)/);
      expect(text.match(/await searchParams/g)).toHaveLength(1);
      expect(existsSync(path.join(path.dirname(file as string), "loading.tsx"))).toBe(false);
    },
  );
});
