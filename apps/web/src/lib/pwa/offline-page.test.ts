// @vitest-environment jsdom
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BID_MARK } from "@auction/branding";
import { GLOBAL_ERROR_PAGE_COLORS } from "@auction/ui/lax/global-error-page-colors";
import { describe, expect, it } from "vitest";
import {
  OFFLINE_PAGE_COPY,
  OFFLINE_PAGE_FONTS,
  OFFLINE_PAGE_PATH,
  renderOfflinePage,
} from "./offline-page";

const BRAND_FONT_DIR = path.resolve(__dirname, "../../../../../packages/branding/fonts");
const PUBLIC_FILE = path.resolve(__dirname, `../../../public${OFFLINE_PAGE_PATH}`);

// `WRITE_OFFLINE_PAGE=1 pnpm exec vitest run src/lib/pwa/offline-page.test.ts` rewrites the file.
if (process.env.WRITE_OFFLINE_PAGE === "1") writeFileSync(PUBLIC_FILE, renderOfflinePage());

/** Loads the page as the test document itself, so axe sees its own title and language. */
async function axeViolations(html: string) {
  document.open();
  document.write(html);
  document.close();
  const axe = (await import("axe-core")).default;
  const results = await axe.run(document, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("the offline page", () => {
  it("is the committed public/offline.html, so the two never drift", () => {
    expect(readFileSync(PUBLIC_FILE, "utf8")).toBe(renderOfflinePage());
  });

  it("is a British English page with one main, the title, the sentence and Try again", () => {
    const doc = parse(renderOfflinePage());
    expect(doc.documentElement.getAttribute("lang")).toBe("en-GB");
    expect(doc.title).toBe("You’re offline · lax bid");
    expect(doc.querySelectorAll("main")).toHaveLength(1);
    expect(doc.querySelector("main h1")?.textContent).toBe(OFFLINE_PAGE_COPY.title);
    expect(doc.querySelector("main p")?.textContent).toBe(
      "lax bid needs a connection to show this page. Check yours, then try again.",
    );
    // An empty href is the address the page stands in for, so Try again reloads it without script.
    const retry = doc.querySelector("main a");
    expect(retry?.textContent).toBe("Try again");
    expect(retry?.getAttribute("href")).toBe("");
    expect(doc.querySelector("script")).toBeNull();
  });

  it("draws Bid's own mark, hidden from assistive tech", () => {
    const svg = parse(renderOfflinePage()).querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("viewBox")).toBe(BID_MARK.viewBox);
    expect(svg?.getAttribute("width")).toBe("60");
    expect(svg?.querySelectorAll("path")).toHaveLength(BID_MARK.ink.length + BID_MARK.mist.length);
  });

  it("carries Montserrat and Outfit inline, the same files the app self-hosts", () => {
    const html = renderOfflinePage();
    for (const { family, file } of OFFLINE_PAGE_FONTS) {
      const bytes = readFileSync(path.join(BRAND_FONT_DIR, file)).toString("base64");
      expect(html).toContain(
        `@font-face{font-family:"${family}";src:url("data:font/woff2;base64,${bytes}") format("woff2");font-weight:100 900;`,
      );
    }
    // Offline, nothing else can load, so the page asks for no other file.
    expect(html).not.toMatch(/url\((?!"data:)/);
    expect(html).not.toMatch(/<link|src="/);
  });

  it("uses the crash page's colours in light and dark, and only the brand faces", () => {
    // The checks are on the page itself, not the inlined font bytes.
    const html = renderOfflinePage().replace(/base64,[A-Za-z0-9+/=]+/g, "base64,");
    for (const scheme of ["light", "dark"] as const) {
      const c = GLOBAL_ERROR_PAGE_COLORS[scheme];
      for (const value of [c.page, c.fg, c.muted, c.onInk]) expect(html).toContain(value);
    }
    expect(html).toContain("@media (prefers-color-scheme:dark)");
    expect(html).not.toMatch(/monospace|Georgia/i);
    expect(html).not.toMatch(/please/i);
    expect(html).not.toContain("'");
  });

  it("has no axe violations", async () => {
    const violations = await axeViolations(renderOfflinePage());
    expect(violations).toEqual([]);
  });
});
