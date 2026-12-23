import { afterEach, describe, expect, it, vi } from "vitest";
import { readCssColor, rgbToHex } from "./read-css-color.js";

describe("rgbToHex", () => {
  it("turns a computed rgb() colour into #rrggbb", () => {
    expect(rgbToHex("rgb(24, 26, 26)")).toBe("#181a1a");
    expect(rgbToHex("rgb(255 255 255)")).toBe("#ffffff");
  });

  it("accepts an opaque rgba()", () => {
    expect(rgbToHex("rgba(180, 35, 24, 1)")).toBe("#b42318");
  });

  it("rejects translucent colours and anything that is not rgb()", () => {
    expect(rgbToHex("rgba(0, 0, 0, 0)")).toBeNull();
    expect(rgbToHex("rgb(0 0 0 / 50%)")).toBeNull();
    expect(rgbToHex("light-dark(#181a1a, #ededeb)")).toBeNull();
    expect(rgbToHex("oklch(0.5 0.1 25)")).toBeNull();
    expect(rgbToHex("")).toBeNull();
  });
});

describe("readCssColor", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.style.removeProperty("--color-on-surface");
  });

  it("returns the fallback when the property is not set", () => {
    expect(readCssColor("--color-not-set", "#123456")).toBe("#123456");
  });

  it("returns the colour the browser resolves, not the raw light-dark() pair", () => {
    document.documentElement.style.setProperty(
      "--color-on-surface",
      "light-dark(#181a1a, #ededeb)",
    );
    const real = window.getComputedStyle;
    vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
      const style = real(element);
      if (element instanceof HTMLSpanElement) {
        return { ...style, color: "rgb(237, 237, 235)" } as CSSStyleDeclaration;
      }
      return style;
    });
    expect(readCssColor("--color-on-surface", "#000000")).toBe("#ededeb");
  });

  it("returns the fallback when the browser cannot resolve the colour", () => {
    document.documentElement.style.setProperty(
      "--color-on-surface",
      "light-dark(#181a1a, #ededeb)",
    );
    const real = window.getComputedStyle;
    vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
      const style = real(element);
      if (element instanceof HTMLSpanElement) {
        return { ...style, color: "" } as CSSStyleDeclaration;
      }
      return style;
    });
    expect(readCssColor("--color-on-surface", "#1c170d")).toBe("#1c170d");
  });

  it("leaves no probe element behind", () => {
    document.documentElement.style.setProperty("--color-on-surface", "#181a1a");
    readCssColor("--color-on-surface", "#000000");
    expect(document.querySelectorAll("html > span")).toHaveLength(0);
  });
});
