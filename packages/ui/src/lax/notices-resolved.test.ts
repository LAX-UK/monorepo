import type { Browser, Page } from "@playwright/test";
import { afterAll, it as baseIt, beforeAll, describe, expect } from "vitest";
import { compileKitCss } from "../test/kit-css.js";
import { launch, noticeBundle, pageWith, staffTokenBlock } from "../test/motion-browser.js";

/**
 * Notices and form errors in Chromium (docs/design/motion-coverage.md, MC4): the real kit error
 * summary, field error, alert notice and live region, mounted with React and styled by the real
 * kit stylesheet. A click on Save raises the errors with animations slowed to 1% through the CDP
 * Animation domain, so the frame right after it is read mid-flight on any machine. Nothing reads
 * the stylesheet's text.
 */
type Who = "public" | "staff" | "account";
type Mode = "none" | "os-reduce" | "force-reduce" | "force-allow-os-reduce";

const WHO: Who[] = ["public", "staff", "account"];
const MODES: Mode[] = ["none", "os-reduce", "force-reduce", "force-allow-os-reduce"];

const KIT_FILES = [
  "error-summary.tsx",
  "field.tsx",
  "notice-live.tsx",
  "notice-live-region.tsx",
  "input.tsx",
];
/** The probed elements: the real kit nodes, by the selector that finds each. */
const TARGETS = {
  summary: ".lax-error-summary",
  field: ".lax-field-error",
  alert: '[data-probe="alert"]',
  live: '[data-probe="live"]',
} as const;
type Target = keyof typeof TARGETS;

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
let css = "";
beforeAll(async () => {
  const launched = await launch();
  available = launched !== null;
  browser = launched as Browser;
  css = `${await compileKitCss(KIT_FILES)}\n${staffTokenBlock()}`;
}, 60_000);
afterAll(async () => {
  await browser?.close();
});

function htmlAttributes(who: Who, mode: Mode): string {
  const reduce = mode === "force-reduce" ? ' data-reduce-motion="force-reduce"' : "";
  const allow = mode === "force-allow-os-reduce" ? ' data-reduce-motion="force-allow"' : "";
  const product = who === "account" ? ' data-lax-product="account"' : "";
  return `${reduce}${allow}${product}`;
}

async function notices(options: {
  who?: Who;
  mode?: Mode;
  present?: boolean;
  width?: number;
  autoFocus?: boolean;
  /** Focus a control outside the notices before they mount, as a clicked link leaves it after a navigation. */
  focusOutside?: boolean;
}) {
  const who = options.who ?? "public";
  const mode = options.mode ?? "none";
  const density = who === "staff" ? "staff" : "client";
  const page = await pageWith(browser, {
    css,
    body: `<div data-lax-density="${density}" style="padding:16px;max-width:560px"><div id="host"></div></div><a id="outside" href="#outside">Outside link</a>`,
    htmlAttributes: htmlAttributes(who, mode),
    reducedMotion:
      mode === "os-reduce" || mode === "force-allow-os-reduce" ? "reduce" : "no-preference",
    ...(options.width ? { width: options.width } : {}),
  });
  await page.addScriptTag({ content: await noticeBundle() });
  if (options.focusOutside) await page.focus("#outside");
  await page.evaluate(
    ({ present, autoFocus }) =>
      (
        window as unknown as {
          mountNotices: (id: string, present: boolean, autoFocus: boolean) => void;
        }
      ).mountNotices("host", present, autoFocus),
    { present: options.present ?? false, autoFocus: options.autoFocus ?? false },
  );
  await page.waitForSelector("#save");
  return page;
}

type Frame = {
  present: boolean;
  opacity: number;
  /** The running transitions' properties, sorted. */
  running: string[];
  duration: number;
  /** translateY in px, read from the computed `translate`. */
  rise: number;
  top: number;
  height: number;
};

const read = (selector: string): Frame | null => {
  const el = document.querySelector(selector) as HTMLElement | null;
  if (!el) return null;
  const style = getComputedStyle(el);
  const box = el.getBoundingClientRect();
  const translate =
    style.translate === "none" ? 0 : Number.parseFloat(style.translate.split(" ")[1] ?? "0");
  return {
    present: true,
    opacity: Number(style.opacity),
    running: el
      .getAnimations()
      .filter((a): a is CSSTransition => a instanceof CSSTransition)
      .map((a) => a.transitionProperty)
      .sort(),
    duration: Number.parseFloat(style.transitionDuration.split(",")[0] ?? "0") * 1000,
    rise: translate,
    top: box.top + window.scrollY,
    height: box.height,
  };
};

/** Clicks Save with animations at 1%, reads each target in the next frame, then restores the rate. */
async function raise(page: Page): Promise<Record<Target, Frame | null>> {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Animation.enable");
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 0.01 });
    await page.focus("#save");
    await page.click("#save");
    const frames = await page.evaluate(
      ({ read: fn, targets }) => {
        const reader = new Function(`return (${fn})`)() as (s: string) => unknown;
        return Object.fromEntries(Object.entries(targets).map(([k, s]) => [k, reader(s)]));
      },
      { read: read.toString(), targets: TARGETS },
    );
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
    return frames as Record<Target, Frame | null>;
  } finally {
    await cdp.detach();
  }
}

const settled = (page: Page) =>
  page.waitForFunction(
    (selectors) =>
      selectors.every((s) => {
        const el = document.querySelector(s) as HTMLElement | null;
        return el && Number(getComputedStyle(el).opacity) === 1 && el.getAnimations().length === 0;
      }),
    Object.values(TARGETS),
    { timeout: 3000 },
  );

/** The design, written out per audience and mode (all in ms). */
function expected(who: Who, mode: Mode): { duration: number; rise: number; plays: boolean } {
  const reduced = mode === "os-reduce" || mode === "force-reduce";
  if (reduced) {
    return who === "public"
      ? { duration: 120, rise: 0, plays: true }
      : { duration: 0, rise: 0, plays: false };
  }
  return who === "staff"
    ? { duration: 150, rise: 0, plays: true }
    : who === "account"
      ? { duration: 200, rise: 0, plays: true }
      : { duration: 200, rise: 4, plays: true };
}

describe("notices and form errors raised by an action (MC4)", () => {
  for (const who of WHO) {
    for (const mode of MODES) {
      it(`${who}, motion ${mode}: summary, field error and alerts fade as designed`, async () => {
        const page = await notices({ who, mode });
        try {
          const frames = await raise(page);
          const want = expected(who, mode);
          for (const key of Object.keys(TARGETS) as Target[]) {
            const frame = frames[key];
            expect(frame, `${key} mounted`).not.toBeNull();
            if (!want.plays) {
              expect(frame?.running, `${key} running`).toEqual([]);
              expect(frame?.opacity, `${key} opacity`).toBe(1);
              continue;
            }
            expect(frame?.running, `${key} running`).toContain("opacity");
            expect(frame?.opacity, `${key} opacity`).toBeLessThan(1);
            expect(frame?.duration, `${key} duration`).toBe(want.duration);
            expect(Math.abs(frame?.rise ?? 0), `${key} rise`).toBeLessThanOrEqual(want.rise);
            expect(Math.abs(frame?.rise ?? 0) > 0, `${key} moves`).toBe(want.rise > 0);
          }
          await settled(page);
        } finally {
          await page.close();
        }
      }, 30_000);
    }
  }

  it("the public rise is 4px at the start and the notice ends fully visible and still", async () => {
    const page = await notices({});
    try {
      const frames = await raise(page);
      expect(frames.summary?.rise).toBeGreaterThan(3);
      expect(frames.summary?.rise).toBeLessThanOrEqual(4);
      await settled(page);
      expect(await page.evaluate(read, TARGETS.summary)).toMatchObject({ rise: 0, opacity: 1 });
    } finally {
      await page.close();
    }
  }, 30_000);

  for (const width of [1440, 375]) {
    it(`the space is taken in the first frame: no box moves while it fades (${width}px)`, async () => {
      const page = await notices({ width });
      try {
        const frames = await raise(page);
        const below = await page.evaluate(
          () => document.getElementById("below")?.getBoundingClientRect().top ?? 0,
        );
        await settled(page);
        const after = await page.evaluate(
          ({ read: fn, targets, below: b }) => {
            const reader = new Function(`return (${fn})`)() as (s: string) => {
              top: number;
              height: number;
            };
            return {
              below: document.getElementById("below")?.getBoundingClientRect().top === b,
              boxes: Object.fromEntries(Object.entries(targets).map(([k, s]) => [k, reader(s)])),
            };
          },
          { read: read.toString(), targets: TARGETS, below },
        );
        expect(after.below, "the line below stays put").toBe(true);
        for (const key of Object.keys(TARGETS) as Target[]) {
          const now = frames[key];
          const end = after.boxes[key] as { top: number; height: number };
          expect(now?.height, `${key} height`).toBe(end.height);
          // The 4px rise is the only difference, and it is a paint offset, not layout.
          expect(Math.abs((now?.top ?? 0) - end.top), `${key} top`).toBeLessThanOrEqual(4);
        }
      } finally {
        await page.close();
      }
    }, 30_000);
  }

  it("errors already in the page at load play nothing, and focusing a field does not start them", async () => {
    const page = await notices({ present: true });
    try {
      for (const key of Object.keys(TARGETS) as Target[]) {
        const frame = await page.evaluate(read, TARGETS[key]);
        if (key === "alert" || key === "live" || key === "summary" || key === "field") {
          expect(frame?.running ?? [], `${key} at load`).toEqual([]);
          expect(frame?.opacity ?? 1, `${key} opacity at load`).toBe(1);
        }
      }
      await page.focus("#name");
      await page.focus("#save");
      for (const key of Object.keys(TARGETS) as Target[]) {
        const frame = await page.evaluate(read, TARGETS[key]);
        expect(frame?.running ?? [], `${key} after focus`).toEqual([]);
        expect(frame?.opacity ?? 1, `${key} opacity after focus`).toBe(1);
      }
    } finally {
      await page.close();
    }
  }, 30_000);

  const still = async (page: Page, what: string) => {
    for (const key of Object.keys(TARGETS) as Target[]) {
      const frame = await page.evaluate(read, TARGETS[key]);
      expect(frame, `${key} mounted`).not.toBeNull();
      expect(frame?.running, `${what}: ${key} running`).toEqual([]);
      expect(frame?.opacity, `${what}: ${key} opacity`).toBe(1);
    }
    expect(await page.locator("[data-lax-raised]").count(), `${what}: marker`).toBe(0);
  };

  it("notices that arrive with a page while a link outside them holds focus do not animate", async () => {
    const page = await notices({ present: true, focusOutside: true });
    try {
      expect(await page.evaluate(() => document.activeElement?.id)).toBe("outside");
      await still(page, "soft navigation");
    } finally {
      await page.close();
    }
  }, 30_000);

  it("an autofocus page with an error summary present at load does not animate", async () => {
    const page = await notices({ present: true, autoFocus: true });
    try {
      expect(await page.evaluate(() => document.activeElement?.className ?? "")).toContain(
        "lax-error-summary",
      );
      await still(page, "autofocus");
      await page.focus("#name");
      await still(page, "autofocus then field focus");
    } finally {
      await page.close();
    }
  }, 30_000);

  it("an error summary and a live-region notice raised by an action carry the marker and fade", async () => {
    const page = await notices({ focusOutside: true });
    try {
      const frames = await raise(page);
      expect(frames.summary?.running).toContain("opacity");
      expect(frames.live?.running).toContain("opacity");
      expect(frames.field?.running).toContain("opacity");
      expect(await page.locator(".lax-error-summary[data-lax-raised]").count()).toBe(1);
      expect(await page.locator('[data-probe="live"][data-lax-raised]').count()).toBe(1);
      expect(await page.locator("[data-lax-live][data-lax-raised]").count()).toBe(0);
      expect(await page.locator('[data-probe="info"][data-lax-raised]').count()).toBe(0);
      await settled(page);
    } finally {
      await page.close();
    }
  }, 30_000);

  it("LAX Account fades without a rise", async () => {
    const page = await notices({ who: "account" });
    try {
      const frames = await raise(page);
      for (const key of Object.keys(TARGETS) as Target[]) {
        expect(frames[key]?.running, `${key} running`).toContain("opacity");
        expect(frames[key]?.rise, `${key} rise`).toBe(0);
        expect(frames[key]?.duration, `${key} duration`).toBe(200);
      }
      await settled(page);
    } finally {
      await page.close();
    }
  }, 30_000);

  it("a notice that is in the page from the start (info, status) never animates", async () => {
    const page = await notices({});
    try {
      await raise(page);
      const info = await page.evaluate(read, '[data-probe="info"]');
      expect(info?.running).toEqual([]);
      expect(info?.opacity).toBe(1);
    } finally {
      await page.close();
    }
  }, 30_000);

  it("focus moves to the summary at once and the alert roles are unchanged", async () => {
    const page = await notices({});
    try {
      await page.click("#save");
      const state = await page.evaluate(() => ({
        focused: document.activeElement?.classList.contains("lax-error-summary") ?? false,
        summaryRole: document.querySelector(".lax-error-summary")?.getAttribute("role"),
        fieldAlert: document.querySelector(".lax-field-error")?.getAttribute("role"),
        alertRole: document.querySelector('[data-probe="alert"]')?.getAttribute("role"),
        liveRegion: document.querySelector("[data-lax-live]")?.getAttribute("aria-live"),
      }));
      expect(state).toEqual({
        focused: true,
        summaryRole: "alert",
        fieldAlert: null,
        alertRole: "alert",
        liveRegion: "assertive",
      });
    } finally {
      await page.close();
    }
  }, 30_000);
});
