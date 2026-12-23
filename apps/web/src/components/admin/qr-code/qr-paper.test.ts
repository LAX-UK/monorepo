import { afterEach, describe, expect, it, vi } from "vitest";
import {
  escapeHtml,
  lotQrLabelsPrintDocument,
  qrCodePrintDocument,
  readPaperColours,
} from "./qr-paper";

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.removeAttribute("style");
});

/** A page whose tokens resolve by the root's colour scheme, as `light-dark()` does. */
function mockTokens(values: Record<string, { light: string; dark: string }>, pageScheme: string) {
  const seen: string[] = [];
  vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
    const root = document.documentElement;
    const scheme = root.style.colorScheme || pageScheme;
    return {
      getPropertyValue: (name: string) => (values[name] ? "light-dark(a, b)" : ""),
      get color() {
        const token = (el as HTMLElement).style.color.replace(/^var\((.+)\)$/, "$1");
        seen.push(`${token}:${scheme}`);
        const pair = values[token];
        return pair ? pair[scheme === "dark" ? "dark" : "light"] : "";
      },
    } as unknown as CSSStyleDeclaration;
  });
  return seen;
}

const TOKENS = {
  "--lax-fg": { light: "rgb(24, 26, 26)", dark: "rgb(237, 237, 235)" },
  "--lax-line": { light: "rgb(229, 229, 227)", dark: "rgb(43, 46, 46)" },
  "--lax-surface": { light: "rgb(255, 255, 255)", dark: "rgb(24, 26, 26)" },
};

describe("readPaperColours", () => {
  it("reads ink, hairline and paper in the light scheme when the page is dark", () => {
    mockTokens(TOKENS, "dark");
    expect(readPaperColours()).toEqual({ ink: "#181a1a", line: "#e5e5e3", paper: "#ffffff" });
  });

  it("gives the same colours in a light page", () => {
    mockTokens(TOKENS, "light");
    expect(readPaperColours()).toEqual({ ink: "#181a1a", line: "#e5e5e3", paper: "#ffffff" });
  });

  it("puts the page's own colour scheme back", () => {
    mockTokens(TOKENS, "dark");
    document.documentElement.style.colorScheme = "dark";
    readPaperColours();
    expect(document.documentElement.style.colorScheme).toBe("dark");
    document.documentElement.removeAttribute("style");
    readPaperColours();
    expect(document.documentElement.style.colorScheme).toBe("");
  });

  it("falls back to plain black ink on white paper where the tokens cannot be read", () => {
    expect(readPaperColours()).toEqual({ ink: "black", line: "gainsboro", paper: "white" });
  });
});

describe("print documents", () => {
  const colours = { ink: "#181a1a", line: "#e5e5e3", paper: "#ffffff" };

  it("sets the text and the frame of one QR code from the colours and escapes the words", () => {
    const html = qrCodePrintDocument(
      { title: 'Sale "A" <1>', shortUrl: "https://lax.bid/q/a&b", svg: "<svg></svg>" },
      colours,
    );
    expect(html).toContain("color:#181a1a");
    expect(html).toContain("border:1px solid #e5e5e3");
    expect(html).toContain("<p>Sale &quot;A&quot; &lt;1&gt;</p>");
    expect(html).toContain("<p>https://lax.bid/q/a&amp;b</p>");
    expect(html).toContain('<div class="qr"><svg></svg></div>');
  });

  it("sets the text and the label frames of a sheet from the colours", () => {
    const html = lotQrLabelsPrintDocument('<section class="label"></section>', colours);
    expect(html).toContain("color:#181a1a;margin:24px");
    expect(html).toContain(".label{break-inside:avoid;border:1px solid #e5e5e3");
    expect(html).toContain('<div class="grid"><section class="label"></section></div>');
  });

  it("escapes ampersands, angle brackets and quotes", () => {
    expect(escapeHtml(`<a href="x">&</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
  });
});
