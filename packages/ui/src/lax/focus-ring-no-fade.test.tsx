import type { Browser } from "@playwright/test";
import { afterAll, it as baseIt, beforeAll, describe, expect } from "vitest";
import { LAX_SYSTEM_CSS, launch, pageWith } from "../test/motion-browser.js";

/**
 * Focus rings never animate (motion.md). A colour transition that includes `outline-color`, which
 * is what Tailwind's `transition-colors` expands to, would fade the ring in from the element's
 * text colour. The LAX system stylesheet sets the ring colour on every focusable element at rest,
 * so focusing changes only the discrete outline style. Chromium resolves it below.
 */
const CSS = `${LAX_SYSTEM_CSS}
a, button { color: rgb(200, 0, 0); transition: color 150ms, background-color 150ms, border-color 150ms, outline-color 150ms; }
a:focus-visible, button:focus-visible { outline: var(--lax-focus-width) solid var(--lax-focus); outline-offset: var(--lax-focus-offset); }`;
const BODY = `<a href="#x">Link</a><button type="button">Button</button><input aria-label="Field" />`;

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

describe("focus ring does not fade", () => {
  it("starts no transition when the keyboard reaches a link, a button or a field", async () => {
    const page = await pageWith(browser, { css: CSS, body: BODY });
    try {
      for (const label of ["Link", "Button", "Field"]) {
        await page.keyboard.press("Tab");
        const state = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          return {
            focusVisible: el.matches(":focus-visible"),
            running: document
              .getAnimations()
              .map((a) => (a as CSSTransition).transitionProperty ?? a.id),
          };
        });
        expect(state.focusVisible, label).toBe(true);
        expect(state.running, label).toEqual([]);
      }
    } finally {
      await page.close();
    }
  });

  it("carries the ring colour at rest, whatever the text colour", async () => {
    const page = await pageWith(browser, { css: CSS, body: BODY });
    try {
      const colours = await page.evaluate(() => {
        const ring = getComputedStyle(document.documentElement).getPropertyValue("--lax-focus");
        const probe = document.createElement("i");
        probe.style.color = ring;
        document.body.append(probe);
        const expected = getComputedStyle(probe).color;
        return {
          expected,
          rest: ["a", "button", "input"].map(
            (s) => getComputedStyle(document.querySelector(s) as Element).outlineColor,
          ),
        };
      });
      for (const rest of colours.rest) expect(rest).toBe(colours.expected);
    } finally {
      await page.close();
    }
  });
});
