import { afterEach, describe, expect, it, vi } from "vitest";
import { readLaxColour } from "./read-colour.js";

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.removeAttribute("style");
});

describe("readLaxColour", () => {
  it("returns the fallback when the token is not set", () => {
    expect(readLaxColour("fg", "#123456")).toBe("#123456");
  });

  it("reads a token as a hex literal from the page", () => {
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (el) =>
        ({
          getPropertyValue: (name: string) => (name === "--lax-fg" ? "light-dark(a, b)" : ""),
          color: el instanceof HTMLSpanElement ? "rgb(24, 26, 26)" : "",
        }) as CSSStyleDeclaration,
    );
    expect(readLaxColour("fg", "#000000")).toBe("#181a1a");
  });

  it("accepts the token with or without the --lax- prefix", () => {
    const seen: string[] = [];
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      () =>
        ({
          getPropertyValue: (name: string) => {
            seen.push(name);
            return "";
          },
        }) as unknown as CSSStyleDeclaration,
    );
    readLaxColour("danger-solid", "#000000");
    readLaxColour("lax-danger-solid", "#000000");
    readLaxColour("--lax-danger-solid", "#000000");
    expect(seen).toEqual(["--lax-danger-solid", "--lax-danger-solid", "--lax-danger-solid"]);
  });

  it("falls back for a colour with transparency", () => {
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      () =>
        ({
          getPropertyValue: () => "x",
          color: "rgba(0, 0, 0, 0.5)",
        }) as unknown as CSSStyleDeclaration,
    );
    expect(readLaxColour("scrim", "#111111")).toBe("#111111");
  });
});
