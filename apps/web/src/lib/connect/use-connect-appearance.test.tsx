import { readFileSync } from "node:fs";
import path from "node:path";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A resolver standing in for the browser: it knows the colours the page's tokens resolve to in each
// scheme and hands back the fallback for anything else, which is what `readCssColor` does.
const resolved = vi.hoisted(() => ({ tokens: {} as Record<string, string> }));
vi.mock("@auction/ui/lib/read-css-color", () => ({
  readCssColor: (name: string, fallback: string) => resolved.tokens[name] ?? fallback,
}));

import { useConnectAppearance } from "./use-connect-appearance";

// What the tokens resolve to in the app, from `globals.css`, `tokens-dark.css` and the lax system
// (`packages/branding/public/lax-system.css`, `brand-primitives.css`).
const RESOLVED = {
  light: {
    "--color-primary": "#000000", // --color-brand-obsidian
    "--color-page-bg": "#ffffff",
    "--color-on-surface": "#181a1a", // --lax-fg
    "--color-error": "#b42318", // --lax-danger
  },
  dark: {
    "--color-primary": "#f6f4ee", // --brand-paper
    "--color-surface-container": "#333534",
    "--color-on-surface": "#ededeb", // --lax-fg
    "--color-error": "#f6a49c", // --lax-danger-fg
  },
} as const;

function setScheme(scheme: "light" | "dark") {
  document.documentElement.classList.toggle("dark", scheme === "dark");
}

describe("useConnectAppearance", () => {
  beforeEach(() => setScheme("light"));
  afterEach(() => {
    resolved.tokens = {};
    setScheme("light");
  });

  it("passes Stripe the colours the page resolves in light", () => {
    resolved.tokens = { ...RESOLVED.light };
    const { result } = renderHook(() => useConnectAppearance());
    expect(result.current.overlays).toBe("dialog");
    expect(result.current.variables).toMatchObject({
      colorPrimary: "#000000",
      colorBackground: "#ffffff",
      colorText: "#181a1a",
      colorDanger: "#b42318",
      fontFamily: "var(--font-body, system-ui, sans-serif)",
      borderRadius: "8px",
    });
  });

  it("passes Stripe the colours the page resolves in dark", () => {
    setScheme("dark");
    resolved.tokens = { ...RESOLVED.dark };
    const { result } = renderHook(() => useConnectAppearance());
    expect(result.current.variables).toMatchObject({
      colorPrimary: "#f6f4ee",
      colorBackground: "#333534",
      colorText: "#ededeb",
      colorDanger: "#f6a49c",
      fontFamily: "var(--font-body, system-ui, sans-serif)",
      borderRadius: "8px",
    });
  });

  it("falls back to Bid's accent when the primary token does not resolve: light", () => {
    const { result } = renderHook(() => useConnectAppearance());
    expect(result.current.variables).toMatchObject({
      colorPrimary: "#000000",
      colorBackground: "#ffffff",
      colorText: "#181a1a",
      colorDanger: "#b42318",
    });
  });

  it("falls back to Bid's accent when the primary token does not resolve: dark", () => {
    setScheme("dark");
    const { result } = renderHook(() => useConnectAppearance());
    expect(result.current.variables).toMatchObject({
      colorPrimary: "#f2f1df",
      colorBackground: "#181a1a",
      colorText: "#ededeb",
      colorDanger: "#ef6a5e",
    });
  });

  it("keeps the other tokens when only the primary fails to resolve", () => {
    const { "--color-primary": _unresolved, ...rest } = RESOLVED.light;
    resolved.tokens = rest;
    const { result } = renderHook(() => useConnectAppearance());
    expect(result.current.variables?.colorPrimary).toBe("#000000");
    expect(result.current.variables?.colorText).toBe("#181a1a");
  });
});

describe("the stylesheet the resolved values above come from", () => {
  const read = (file: string) => readFileSync(path.resolve(__dirname, file), "utf8");

  it("still maps --color-primary to obsidian", () => {
    const globals = read("../../app/globals.css");
    expect(globals).toMatch(/--color-primary:\s*var\(--color-brand-obsidian\)\s*;/);
    expect(globals).toMatch(/--color-brand-obsidian:\s*#000000\s*;/);
  });

  it("still maps the dark --color-primary to the brand paper", () => {
    const dark = read("../../styles/tokens-dark.css");
    expect(dark).toMatch(/--color-primary:\s*var\(--brand-paper\)\s*;/);
    expect(dark).toMatch(/--color-surface-container:\s*#333534\s*;/);
  });
});
