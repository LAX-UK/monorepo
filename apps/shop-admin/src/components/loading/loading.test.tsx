import { readFileSync, readdirSync, statSync } from "node:fs";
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

describe("loading files stay server only", () => {
  const loadingFiles = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return loadingFiles(full);
      return name === "loading.tsx" ? [full] : [];
    });
  // What a loading screen may import: the staff kit's `server` entry (which reaches no client
  // module) and this app's own screens. Next adds every client module a server import graph
  // reaches to the route's script, so the `@auction/staff-ui` entry, which re-exports the whole
  // kit, is out, whatever is taken from it.
  const ALLOWED = ["@auction/staff-ui/server", "@/lib/list-screens", "@/components/loading/"];
  // Older screens, whose pages already ship the kit client skeletons they use.
  const OLDER = ["framing", "editorial/featured", "settings/delivery-regions"];
  const files = [
    ...loadingFiles(app).filter(
      (file) => !OLDER.some((older) => file.includes(`${older}${path.sep}`)),
    ),
    ...readdirSync(here)
      .filter((name) => /\.tsx$/.test(name) && !/\.test\./.test(name))
      .map((name) => path.join(here, name)),
  ];

  it("has the screens it should", () => {
    expect(loadingFiles(app).length).toBeGreaterThan(30);
  });

  it.each(files.map((file) => [path.relative(path.resolve(here, "..", ".."), file), file]))(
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
});
