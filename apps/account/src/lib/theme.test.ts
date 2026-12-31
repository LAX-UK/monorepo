// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_LEGACY_THEME_STORAGE_KEY, ACCOUNT_THEME_INIT_SNIPPET } from "./theme";

function stubSystem(prefersDark: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({ matches: prefersDark && query === "(prefers-color-scheme: dark)" }) as MediaQueryList,
  );
}

function runSnippet(): boolean {
  new Function(ACCOUNT_THEME_INIT_SNIPPET)();
  return document.documentElement.classList.contains("dark");
}

beforeEach(() => {
  localStorage.clear();
  document.cookie = "lax_theme=;path=/;max-age=0";
  document.documentElement.classList.remove("dark");
  stubSystem(false);
});

afterEach(() => vi.unstubAllGlobals());

describe("lax account theme bootstrap", () => {
  it("moves an old dark choice to lax_theme and is dark on the first paint", () => {
    localStorage.setItem(ACCOUNT_LEGACY_THEME_STORAGE_KEY, "dark");
    expect(runSnippet()).toBe(true);
    expect(localStorage.getItem("lax_theme")).toBe("dark");
    expect(document.cookie).toContain("lax_theme=dark");
    expect(localStorage.getItem(ACCOUNT_LEGACY_THEME_STORAGE_KEY)).toBeNull();
  });

  it("keeps an old light choice over a dark device", () => {
    stubSystem(true);
    localStorage.setItem(ACCOUNT_LEGACY_THEME_STORAGE_KEY, "light");
    expect(runSnippet()).toBe(false);
    expect(localStorage.getItem("lax_theme")).toBe("light");
  });

  it("does not overwrite a choice already made under lax_theme", () => {
    localStorage.setItem("lax_theme", "light");
    localStorage.setItem(ACCOUNT_LEGACY_THEME_STORAGE_KEY, "dark");
    expect(runSnippet()).toBe(false);
    expect(localStorage.getItem("lax_theme")).toBe("light");
    expect(localStorage.getItem(ACCOUNT_LEGACY_THEME_STORAGE_KEY)).toBeNull();
  });

  it("migrates only once", () => {
    localStorage.setItem(ACCOUNT_LEGACY_THEME_STORAGE_KEY, "dark");
    runSnippet();
    localStorage.setItem("lax_theme", "light");
    document.cookie = "lax_theme=light;path=/";
    expect(runSnippet()).toBe(false);
  });

  it("ignores a junk old value and follows the device", () => {
    stubSystem(true);
    localStorage.setItem(ACCOUNT_LEGACY_THEME_STORAGE_KEY, "purple");
    expect(runSnippet()).toBe(true);
    expect(localStorage.getItem("lax_theme")).toBeNull();
    expect(localStorage.getItem(ACCOUNT_LEGACY_THEME_STORAGE_KEY)).toBeNull();
  });

  it("follows the device when nothing was ever chosen", () => {
    stubSystem(true);
    expect(runSnippet()).toBe(true);
    expect(localStorage.getItem("lax_theme")).toBeNull();
  });
});
