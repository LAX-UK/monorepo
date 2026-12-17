import type { Browser, Page } from "@playwright/test";
import { afterAll, it as baseIt, beforeAll, describe, expect } from "vitest";
import {
  LAX_SYSTEM_CSS,
  MOTION_SOURCE,
  launch,
  pageWith,
  staffTokenBlock,
} from "../test/motion-browser.js";

/**
 * What the browser does with a tab panel, from the real stylesheets: the panel that becomes active
 * fades in; a panel present at first paint does not. Markup mirrors what the kit renders: the lax
 * `Tabs` (`data-lax-motion="tabpanel"` added on the first switch, state flips inactive -> active)
 * and a Radix `TabsContent`, which carries no marker and is matched by `role="tabpanel"` plus
 * `data-orientation` (Radix writes `animation-duration: 0s` inline on a panel that is active when
 * it mounts).
 */
const CSS = `${LAX_SYSTEM_CSS}\n${staffTokenBlock()}\n${MOTION_SOURCE}`;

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

const panels = (marked: boolean, radixGuard: boolean, radix = false) => {
  const extra = `${marked ? 'data-lax-motion="tabpanel"' : ""} ${radix ? 'data-orientation="horizontal"' : ""}`;
  return (
    `<div id="a" role="tabpanel" ${extra} data-state="active"${radixGuard ? ' style="animation-duration:0s"' : ""}>A</div>` +
    `<div id="b" role="tabpanel" ${extra} data-state="inactive">B</div>`
  );
};
const radixPanels = (radixGuard = false) => panels(false, radixGuard, true);

type Who = "public" | "staff" | "account";
async function load(body: string, options: { who?: Who; reduce?: boolean } = {}) {
  const shell =
    options.who === "staff" ? '<div data-lax-density="staff">' : '<div data-lax-density="client">';
  return pageWith(browser, {
    css: CSS,
    body: `${shell}${body}</div>`,
    htmlAttributes: options.who === "account" ? ' data-lax-product="account"' : "",
    reducedMotion: options.reduce ? "reduce" : "no-preference",
  });
}

async function anim(page: Page, id: string) {
  return page.evaluate((i) => {
    const s = getComputedStyle(document.getElementById(i) as HTMLElement);
    return {
      name: s.animationName,
      ms: s.animationName === "none" ? 0 : Number.parseFloat(s.animationDuration) * 1000,
    };
  }, id);
}

/** Flips the panel to active (what a tab switch does) and reads the animation the browser starts. */
async function switchTo(page: Page, id: string) {
  return page.evaluate((i) => {
    const el = document.getElementById(i) as HTMLElement;
    el.dataset.state = "active";
    const s = getComputedStyle(el);
    return {
      name: s.animationName,
      ms: s.animationName === "none" ? 0 : Number.parseFloat(s.animationDuration) * 1000,
      opacity: Number(s.opacity),
    };
  }, id);
}

describe("tab panel fade in a real browser", () => {
  it("fades the panel in when the reader switches tabs", async () => {
    const page = await load(panels(true, false));
    try {
      const run = await switchTo(page, "b");
      expect(run.name).toBe("lax-fade-in");
      expect(run.opacity).toBeLessThan(1);
    } finally {
      await page.close();
    }
  });

  it("does not animate a panel that is active at first mount", async () => {
    const page = await load(panels(false, false));
    const radix = await load(panels(true, true));
    try {
      expect((await anim(page, "a")).name).toBe("none");
      expect((await anim(radix, "a")).ms).toBe(0);
    } finally {
      await page.close();
      await radix.close();
    }
  });

  it("runs 150ms for staff and keeps the fade-only keyframes", async () => {
    const page = await load(panels(true, false), { who: "staff" });
    try {
      const run = await switchTo(page, "b");
      expect(run.name).toBe("lax-fade-in");
      expect(run.ms).toBe(150);
    } finally {
      await page.close();
    }
  });

  it("goes instant for staff and account under reduced motion, and a plain fade for public", async () => {
    const staff = await load(panels(true, false), { who: "staff", reduce: true });
    const account = await load(panels(true, false), { who: "account", reduce: true });
    const pub = await load(panels(true, false), { reduce: true });
    try {
      expect((await switchTo(staff, "b")).name).toBe("none");
      expect((await switchTo(account, "b")).name).toBe("none");
      const p = await switchTo(pub, "b");
      expect(p.name).toBe("lax-fade-in");
    } finally {
      await staff.close();
      await account.close();
      await pub.close();
    }
  });

  it("fades an unmarked Radix panel (role + data-orientation) on a switch, not at first mount", async () => {
    const page = await load(radixPanels());
    const mounted = await load(radixPanels(true));
    const bare = await load(panels(false, false));
    try {
      const run = await switchTo(page, "b");
      expect(run.name).toBe("lax-fade-in");
      expect((await anim(mounted, "a")).ms).toBe(0);
      // A tabpanel with neither marker nor data-orientation is not matched.
      expect((await switchTo(bare, "b")).name).toBe("none");
    } finally {
      await page.close();
      await mounted.close();
      await bare.close();
    }
  });

  it("runs the Radix panel at 150ms for staff and follows reduced motion", async () => {
    const staff = await load(radixPanels(), { who: "staff" });
    const staffReduced = await load(radixPanels(), { who: "staff", reduce: true });
    const account = await load(radixPanels(), { who: "account", reduce: true });
    const pub = await load(radixPanels(), { reduce: true });
    try {
      const s = await switchTo(staff, "b");
      expect(s.name).toBe("lax-fade-in");
      expect(s.ms).toBe(150);
      expect((await switchTo(staffReduced, "b")).name).toBe("none");
      expect((await switchTo(account, "b")).name).toBe("none");
      expect((await switchTo(pub, "b")).name).toBe("lax-fade-in");
    } finally {
      await staff.close();
      await staffReduced.close();
      await account.close();
      await pub.close();
    }
  });
});
