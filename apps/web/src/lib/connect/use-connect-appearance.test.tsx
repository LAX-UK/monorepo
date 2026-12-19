import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A resolver standing in for the browser: it knows the tokens the page defines in each scheme and
// hands back the fallback for anything else, which is what `readCssColor` does.
const resolved = vi.hoisted(() => ({ tokens: {} as Record<string, string> }));
vi.mock("@auction/ui/lib/read-css-color", () => ({
  readCssColor: (name: string, fallback: string) => resolved.tokens[name] ?? fallback,
}));

import { useConnectAppearance } from "./use-connect-appearance";

const PAGE_TOKENS = {
  light: {
    "--color-primary": "#111111",
    "--color-page-bg": "#fefefe",
    "--color-on-surface": "#181a1a",
    "--color-error": "#b42318",
  },
  dark: {
    "--color-primary": "#f4f3e6",
    "--color-surface-container": "#333534",
    "--color-on-surface": "#ededeb",
    "--color-error": "#ef6a5e",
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

  it.each(["light", "dark"] as const)(
    "passes Stripe the colours the page resolves in %s",
    (scheme) => {
      setScheme(scheme);
      resolved.tokens = { ...PAGE_TOKENS[scheme] };
      const { result } = renderHook(() => useConnectAppearance());
      const v = result.current.variables;
      expect(result.current.overlays).toBe("dialog");
      expect(v?.colorPrimary).toBe(PAGE_TOKENS[scheme]["--color-primary"]);
      expect(v?.colorBackground).toBe(
        scheme === "dark"
          ? PAGE_TOKENS.dark["--color-surface-container"]
          : PAGE_TOKENS.light["--color-page-bg"],
      );
      expect(v?.colorText).toBe(PAGE_TOKENS[scheme]["--color-on-surface"]);
      expect(v?.colorDanger).toBe(PAGE_TOKENS[scheme]["--color-error"]);
      expect(v?.fontFamily).toBe("var(--font-body, system-ui, sans-serif)");
      expect(v?.borderRadius).toBe("8px");
    },
  );

  it("falls back to literals when the page defines nothing: light", () => {
    const { result } = renderHook(() => useConnectAppearance());
    expect(result.current.variables).toMatchObject(FALLBACKS.light);
  });

  it("falls back to literals when the page defines nothing: dark", () => {
    setScheme("dark");
    const { result } = renderHook(() => useConnectAppearance());
    expect(result.current.variables).toMatchObject(FALLBACKS.dark);
  });
});

const FALLBACKS = {
  light: {
    colorPrimary: "#000000",
    colorBackground: "#ffffff",
    colorText: "#1a1614",
    colorDanger: "#b3261e",
  },
  dark: {
    colorPrimary: "#f2f1df",
    colorBackground: "#1a1614",
    colorText: "#f2f1df",
    colorDanger: "#b3261e",
  },
};
