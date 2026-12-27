import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LAX_THEME_INIT_SNIPPET,
  applyLaxTheme,
  laxThemeIsDark,
  laxThemeIsDarkInBrowser,
  parseLaxTheme,
  readLaxTheme,
  toggleLaxTheme,
} from "./lax-theme.js";

function stubSystem(prefersDark: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({ matches: prefersDark && query === "(prefers-color-scheme: dark)" }) as MediaQueryList,
  );
}

function runSnippet() {
  new Function(LAX_THEME_INIT_SNIPPET)();
  return document.documentElement.classList.contains("dark");
}

beforeEach(() => {
  localStorage.clear();
  document.cookie = "lax_theme=;path=/;max-age=0";
  document.documentElement.classList.remove("dark");
  stubSystem(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("lax theme preference", () => {
  it("accepts only light and dark", () => {
    expect(parseLaxTheme("dark")).toBe("dark");
    expect(parseLaxTheme("light")).toBe("light");
    expect(parseLaxTheme("system")).toBeNull();
    expect(parseLaxTheme(undefined)).toBeNull();
  });

  it("follows the system only when nothing was chosen", () => {
    expect(laxThemeIsDark(null, true)).toBe(true);
    expect(laxThemeIsDark("light", true)).toBe(false);
    expect(laxThemeIsDark("dark", false)).toBe(true);
    expect(toggleLaxTheme(true)).toBe("light");
    expect(toggleLaxTheme(false)).toBe("dark");
  });

  it("stores the choice as lax_theme in the cookie and in storage, and sets the class", () => {
    applyLaxTheme("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.cookie).toContain("lax_theme=dark");
    expect(localStorage.getItem("lax_theme")).toBe("dark");
    expect(localStorage.getItem("theme")).toBeNull();
  });
});

describe("one reading order: cookie, storage, legacy storage, system", () => {
  const cases = [
    {
      name: "the cookie wins over storage",
      cookie: "light",
      stored: "dark",
      legacy: null,
      system: true,
      dark: false,
    },
    {
      name: "storage when there is no cookie",
      cookie: null,
      stored: "dark",
      legacy: "light",
      system: false,
      dark: true,
    },
    {
      name: "the old Shop and lax.art key when nothing newer",
      cookie: null,
      stored: null,
      legacy: "dark",
      system: false,
      dark: true,
    },
    {
      name: "the system when nothing was chosen",
      cookie: null,
      stored: null,
      legacy: null,
      system: true,
      dark: true,
    },
    {
      name: "a bad value is ignored",
      cookie: "blue",
      stored: null,
      legacy: null,
      system: false,
      dark: false,
    },
  ] as const;

  it.each(cases)("$name", ({ cookie, stored, legacy, system, dark }) => {
    if (cookie) document.cookie = `lax_theme=${cookie};path=/`;
    if (stored) localStorage.setItem("lax_theme", stored);
    if (legacy) localStorage.setItem("theme", legacy);
    stubSystem(system);
    expect(laxThemeIsDarkInBrowser()).toBe(dark);
    expect(runSnippet()).toBe(dark);
    expect(readLaxTheme()).toBe(
      parseLaxTheme(cookie) ?? parseLaxTheme(stored) ?? parseLaxTheme(legacy),
    );
  });

  it("moves an old-key choice to lax_theme once and removes the old key", () => {
    localStorage.setItem("theme", "dark");
    stubSystem(false);
    expect(runSnippet()).toBe(true);
    expect(localStorage.getItem("lax_theme")).toBe("dark");
    expect(document.cookie).toContain("lax_theme=dark");
    expect(localStorage.getItem("theme")).toBeNull();
  });

  it("migrates in readLaxTheme too, and an existing lax_theme wins over the old key", () => {
    localStorage.setItem("theme", "dark");
    expect(readLaxTheme()).toBe("dark");
    expect(localStorage.getItem("lax_theme")).toBe("dark");
    expect(localStorage.getItem("theme")).toBeNull();

    document.documentElement.classList.remove("dark");
    document.cookie = "lax_theme=;path=/;max-age=0";
    localStorage.setItem("lax_theme", "light");
    localStorage.setItem("theme", "dark");
    expect(runSnippet()).toBe(false);
    expect(localStorage.getItem("lax_theme")).toBe("light");
    expect(localStorage.getItem("theme")).toBeNull();
  });

  it("the snippet survives storage that throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
    });
    stubSystem(true);
    expect(runSnippet()).toBe(true);
    expect(readLaxTheme()).toBeNull();
  });
});

describe("LAX theme cookie name", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is `lax_theme` with no cookie name prefix, and carries the prefix when one is set", async () => {
    vi.resetModules();
    expect((await import("./lax-theme")).LAX_THEME_COOKIE).toBe("lax_theme");
    // Browser code sees only the build-time twin.
    vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
    vi.resetModules();
    const prefixed = await import("./lax-theme");
    expect(prefixed.LAX_THEME_COOKIE).toBe("lax-test-lax_theme");
    expect(prefixed.LAX_THEME_INIT_SNIPPET).toContain('"lax-test-lax_theme"');
  });
});
