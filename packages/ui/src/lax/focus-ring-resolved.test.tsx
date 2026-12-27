import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, Page } from "@playwright/test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, it as baseIt, beforeAll, describe, expect } from "vitest";
import { LAX_SYSTEM_CSS, launch, pageWith } from "../test/motion-browser.js";
import { PlainLink } from "./link.js";
import { SecondaryTabNav } from "./tab-nav.js";

/**
 * The focus ring on kit navigation, as Chromium resolves it: a link drawn with `lax-focus` shows
 * its ring for the keyboard (`:focus-visible`) and not after a mouse click (WCAG 2.4.7 keeps the
 * keyboard ring). `lax-focus` is a Tailwind utility; its rule is read from the real theme.css.
 */
const here = dirname(fileURLToPath(import.meta.url));
const THEME = readFileSync(resolve(here, "theme.css"), "utf8");
const utility = /@utility lax-focus \{([\s\S]*?)\n\}/.exec(THEME);
if (!utility) throw new Error("lax-focus utility not found in theme.css");
const CSS = `${LAX_SYSTEM_CSS}\n.lax-focus {${utility[1]}\n}\na { display: inline-block; padding: 8px; }`;

const items = [
  { id: "a", label: "Cover and home", href: "#a" },
  { id: "b", label: "Documents", href: "#b" },
];
const markup = renderToStaticMarkup(
  React.createElement(SecondaryTabNav, {
    items,
    activeId: "a",
    label: "Content",
    Link: PlainLink,
  }),
);

const it = ((name: string, fn: () => Promise<void>, timeout?: number) =>
  baseIt(
    name,
    async (ctx) => {
      if (!available) return ctx.skip();
      await fn();
    },
    timeout,
  )) as typeof baseIt;

let browser: Browser;
let available = false;
beforeAll(async () => {
  const launched = await launch();
  available = launched !== null;
  browser = launched as Browser;
}, 60_000);
afterAll(async () => {
  if (available) await browser.close();
});

const ring = (page: Page, text: string) =>
  page.evaluate((label) => {
    const el = [...document.querySelectorAll("a")].find((a) => a.textContent?.includes(label));
    if (!el) throw new Error("link not found");
    const style = getComputedStyle(el);
    return {
      focused: document.activeElement === el,
      focusVisible: el.matches(":focus-visible"),
      outlineWidth: style.outlineWidth,
      outlineStyle: style.outlineStyle,
    };
  }, text);

describe("kit navigation focus ring", () => {
  it("a mouse click leaves no ring on the clicked tab", async () => {
    const page = await pageWith(browser, { css: CSS, body: markup });
    try {
      await page.getByRole("link", { name: "Documents" }).click();
      const state = await ring(page, "Documents");
      expect(state.focused).toBe(true);
      expect(state.focusVisible).toBe(false);
      expect(state.outlineStyle).toBe("none");
    } finally {
      await page.close();
    }
  });

  it("the keyboard shows the ring on the tab it reaches", async () => {
    const page = await pageWith(browser, { css: CSS, body: markup });
    try {
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      const state = await ring(page, "Documents");
      expect(state.focusVisible).toBe(true);
      expect(state.outlineStyle).toBe("solid");
      expect(state.outlineWidth).toBe("2px");
    } finally {
      await page.close();
    }
  });
});
