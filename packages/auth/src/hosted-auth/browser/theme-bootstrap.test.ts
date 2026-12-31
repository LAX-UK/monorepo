import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { HOSTED_THEME_SCRIPT } from "../scripts.js";

type Setup = {
  search?: string;
  cookie?: string;
  local?: Record<string, string>;
  session?: Record<string, string>;
  systemDark?: boolean;
};

function store(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
}

/** Runs the real head script against a stand-in page and reports what it did to `<html>`. */
function runBootstrap(setup: Setup) {
  const classes = new Set<string>();
  const local = store(setup.local);
  const session = store(setup.session);
  const document = {
    cookie: setup.cookie ?? "",
    readyState: "complete",
    documentElement: {
      classList: {
        toggle: (name: string, on: boolean) => void (on ? classes.add(name) : classes.delete(name)),
        contains: (name: string) => classes.has(name),
      },
    },
    querySelectorAll: () => [],
    addEventListener: () => {},
  };
  const window = {
    location: { search: setup.search ?? "" },
    matchMedia: () => ({ matches: setup.systemDark ?? false }),
  };
  vm.runInNewContext(HOSTED_THEME_SCRIPT, {
    window,
    document,
    localStorage: local,
    sessionStorage: session,
    URLSearchParams,
    decodeURIComponent,
  });
  return { dark: classes.has("dark"), light: classes.has("light"), session };
}

describe("hosted theme bootstrap (runs before first paint)", () => {
  it("opens in the theme the product sent, whatever the system says", () => {
    expect(runBootstrap({ search: "?theme=dark", systemDark: false }).dark).toBe(true);
    expect(runBootstrap({ search: "?theme=light", systemDark: true })).toMatchObject({
      dark: false,
      light: true,
    });
  });

  it("keeps the hint for the next sign-in step, which has no hint on its address", () => {
    const first = runBootstrap({ search: "?client_id=lax-bid-web&theme=dark" });
    expect(first.session.data.get("lax-hosted-theme-hint")).toBe("dark");
    const next = runBootstrap({
      search: "?client_id=lax-bid-web",
      session: Object.fromEntries(first.session.data),
    });
    expect(next.dark).toBe(true);
  });

  it("ignores any other value and falls back to the saved choice, lax_theme, then the system", () => {
    expect(runBootstrap({ search: "?theme=sepia", systemDark: false }).dark).toBe(false);
    expect(runBootstrap({ search: "?theme=%3Cb%3E", systemDark: true }).dark).toBe(true);
    expect(runBootstrap({ local: { "lax-account-theme": "dark" } }).dark).toBe(true);
    expect(runBootstrap({ cookie: "a=1; lax_theme=dark" }).dark).toBe(true);
    expect(runBootstrap({ local: { lax_theme: "dark" } }).dark).toBe(true);
    expect(runBootstrap({ cookie: "lax_theme=system", systemDark: false }).dark).toBe(false);
    expect(runBootstrap({ systemDark: true }).dark).toBe(true);
  });

  it("lets the hint beat an older saved choice", () => {
    expect(
      runBootstrap({
        search: "?theme=light",
        cookie: "lax_theme=dark",
        local: { "lax-account-theme": "dark" },
      }).dark,
    ).toBe(false);
  });
});
