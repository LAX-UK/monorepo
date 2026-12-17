import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, Page } from "@playwright/test";
import { afterAll, it as baseIt, beforeAll, describe, expect } from "vitest";
import {
  LAX_SYSTEM_CSS,
  MOTION_SOURCE,
  disclosureBundle,
  launch,
  pageWith,
} from "../test/motion-browser.js";

/**
 * Closed FAQ answers findable in page search, in real Chromium with real Radix: the kit Accordion
 * and Collapsible from src/test/disclosure-entry.tsx. CI sets `LAX_REQUIRE_CHROMIUM=1`; on a
 * machine without a browser these tests skip. `window.find` does not fire `beforematch` in headless
 * Chromium, so the find is simulated by the event the browser sends to the panel.
 */
const fromHere = (file: string) => resolve(dirname(fileURLToPath(import.meta.url)), file);

const UNTIL_FOUND_CSS = readFileSync(fromHere("until-found.css"), "utf8");
const CSS = `${LAX_SYSTEM_CSS}\n${MOTION_SOURCE}\n${UNTIL_FOUND_CSS}`;

let browser: Browser;
let available = false;
beforeAll(async () => {
  const launched = await launch();
  available = launched !== null;
  browser = launched as Browser;
}, 60_000);
afterAll(async () => {
  await browser?.close();
});

const it = ((name: string, fn: () => Promise<void>, timeout?: number) =>
  baseIt(
    name,
    async (ctx) => {
      if (!available) return ctx.skip();
      await fn();
    },
    timeout,
  )) as typeof baseIt;

const KINDS = ["accordion", "collapsible"] as const;
type Kind = (typeof KINDS)[number];

async function pageFor(kind: Kind, open: boolean, reducedMotion?: "reduce"): Promise<Page> {
  const page = await pageWith(browser, {
    css: CSS,
    body: '<div data-lax-density="client"><div id="host"></div></div>',
    ...(reducedMotion ? { reducedMotion } : {}),
  });
  await page.addScriptTag({ content: await disclosureBundle() });
  await page.evaluate(
    ({ k, o }) =>
      (
        window as unknown as { mountDisclosure: (a: string, b: string, c: boolean) => void }
      ).mountDisclosure("host", k, o),
    { k: kind, o: open },
  );
  await page.waitForSelector(`#${kind}-t`);
  return page;
}

const panelState = (page: Page, kind: Kind) =>
  page.evaluate((k) => {
    const panel = document.querySelector(`[data-probe="${k}"]`) as HTMLElement;
    const box = panel.getBoundingClientRect();
    return {
      hidden: panel.getAttribute("hidden"),
      state: panel.dataset.state,
      text: panel.textContent,
      height: box.height,
      contentVisibility: getComputedStyle(panel).contentVisibility,
      expanded: document.getElementById(`${k}-t`)?.getAttribute("aria-expanded"),
    };
  }, kind);

describe("closed answers in real Chromium", () => {
  it("a panel that is open in the server HTML shows before the page is live", async () => {
    // The markup the server writes for an open panel, with no script run: the attribute is there.
    const page = await pageWith(browser, {
      css: CSS,
      body: `<div data-lax-density="client"><div data-slot="accordion-item">
        <div data-slot="accordion-content" data-state="open" hidden="until-found" id="open"><div>Answer</div></div>
        <div data-slot="accordion-content" data-state="closed" hidden="until-found" id="closed"><div>Answer</div></div>
      </div></div>`,
    });
    try {
      const heights = await page.evaluate(() =>
        ["open", "closed"].map((id) => document.getElementById(id)?.getBoundingClientRect().height),
      );
      expect(heights[0]).toBeGreaterThan(0);
      expect(heights[1]).toBe(0);
    } finally {
      await page.close();
    }
  }, 30_000);

  for (const kind of KINDS) {
    it(`${kind}: a closed panel holds its answer, hidden until found, and takes no room`, async () => {
      const page = await pageFor(kind, false);
      try {
        const closed = await panelState(page, kind);
        expect(closed.hidden).toBe("until-found");
        expect(closed.text).toContain("A");
        expect(closed.contentVisibility).toBe("hidden");
        expect(closed.height).toBe(0);
      } finally {
        await page.close();
      }
    }, 30_000);

    it(`${kind}: beforematch opens the panel and its trigger agrees`, async () => {
      const page = await pageFor(kind, false);
      try {
        await page.evaluate((k) => {
          document
            .querySelector(`[data-probe="${k}"]`)
            ?.dispatchEvent(new Event("beforematch", { bubbles: true }));
        }, kind);
        await page.waitForFunction(
          (k) => !document.querySelector(`[data-probe="${k}"]`)?.hasAttribute("hidden"),
          kind,
        );
        const open = await panelState(page, kind);
        expect(open).toMatchObject({
          state: "open",
          expanded: "true",
          contentVisibility: "visible",
        });
        expect(open.height).toBeGreaterThan(0);
      } finally {
        await page.close();
      }
    }, 30_000);

    it(`${kind}: a panel open at load is laid out like an open panel and a closed one again hides`, async () => {
      const page = await pageFor(kind, true);
      try {
        const open = await panelState(page, kind);
        expect(open.hidden).toBeNull();
        expect(open.height).toBeGreaterThan(0);
        await page.click(`#${kind}-t`);
        await page.waitForFunction(
          (k) =>
            document.querySelector(`[data-probe="${k}"]`)?.getAttribute("hidden") === "until-found",
          kind,
        );
        expect((await panelState(page, kind)).height).toBe(0);
      } finally {
        await page.close();
      }
    }, 30_000);

    it(`${kind}: every open fades in, not only the first, and reduced motion plays nothing`, async () => {
      for (const reduced of [undefined, "reduce"] as const) {
        const page = await pageFor(kind, false, reduced);
        try {
          const cdp = await page.context().newCDPSession(page);
          await cdp.send("Animation.enable");
          const opens: boolean[] = [];
          for (let round = 0; round < 3; round++) {
            await page.focus(`#${kind}-t`);
            await cdp.send("Animation.setPlaybackRate", { playbackRate: 0.01 });
            await page.click(`#${kind}-t`);
            opens.push(
              await page.evaluate((k) => {
                const panel = document.querySelector(`[data-probe="${k}"]`) as HTMLElement;
                return [panel, ...Array.from(panel.children)].some((n) =>
                  n.getAnimations().some((a) => a instanceof CSSTransition),
                );
              }, kind),
            );
            await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
            await page.waitForFunction(
              (k) =>
                Array.from(
                  (document.querySelector(`[data-probe="${k}"]`) as HTMLElement).children,
                ).every((n) => Number(getComputedStyle(n).opacity) === 1),
              kind,
            );
            await page.click(`#${kind}-t`);
            await page.waitForFunction(
              (k) =>
                document.querySelector(`[data-probe="${k}"]`)?.getAttribute("hidden") ===
                "until-found",
              kind,
            );
          }
          expect(opens).toEqual(reduced ? [false, false, false] : [true, true, true]);
          await cdp.detach();
        } finally {
          await page.close();
        }
      }
    }, 60_000);
  }
});
