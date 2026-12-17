import type { Browser } from "@playwright/test";
import { afterAll, it as baseIt, beforeAll, describe, expect } from "vitest";
import { LAX_SYSTEM_CSS, launch, pageWith } from "../test/motion-browser.js";

/**
 * What the browser does with the native disclosure (`details[data-slot="disclosure"]`): one open
 * at a time through `name`, and a closed answer that stays in the page.
 */
const CSS = LAX_SYSTEM_CSS;

let browser: Browser;
let available = true;
beforeAll(async () => {
  const launched = await launch();
  available = launched !== null;
  browser = launched as Browser;
}, 60_000);
afterAll(async () => {
  await browser?.close();
});
const it = (name: string, fn: () => Promise<void>) =>
  baseIt(
    name,
    async (ctx) => {
      if (!available) return ctx.skip();
      await fn();
    },
    30_000,
  );

const item = (id: string, open = false, name = "") =>
  `<details data-slot="disclosure" id="${id}"${open ? " open" : ""}${name ? ` name="${name}"` : ""}>` +
  `<summary id="${id}-s">Question ${id}</summary><div>Answer ${id} marmalade${id}</div></details>`;

async function load(body: string) {
  return pageWith(browser, {
    css: CSS,
    body: `<div data-lax-density="client">${body}</div>`,
    htmlAttributes: "",
    reducedMotion: "no-preference",
  });
}

describe("native disclosure in a real browser", () => {
  it("opens one at a time when the items share a name", async () => {
    const page = await load(item("a", true, "faq") + item("b", false, "faq") + item("c"));
    try {
      await page.click("#b-s");
      expect(
        await page.evaluate(() => [...document.querySelectorAll("details")].map((d) => d.open)),
      ).toEqual([false, true, false]);
      await page.click("#c-s");
      expect(
        await page.evaluate(() => [...document.querySelectorAll("details")].map((d) => d.open)),
      ).toEqual([false, true, true]);
    } finally {
      await page.close();
    }
  });

  it("keeps a closed answer in the page, hidden by the browser rather than removed", async () => {
    const page = await load(item("a") + item("b"));
    try {
      const closed = await page.evaluate(() => {
        const d = document.getElementById("b") as HTMLDetailsElement;
        const style = getComputedStyle(d, "::details-content");
        return {
          open: d.open,
          text: d.textContent?.includes("marmaladeb"),
          visibility: style.contentVisibility,
        };
      });
      expect(closed.open).toBe(false);
      expect(closed.text).toBe(true);
      expect(closed.visibility).toBe("hidden");
    } finally {
      await page.close();
    }
  });
});
