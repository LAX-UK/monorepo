import type { Browser, Page } from "@playwright/test";
import { afterAll, it as baseIt, beforeAll, describe, expect } from "vitest";
import {
  IMAGE_FADE_SOURCE,
  LAX_SYSTEM_CSS,
  launch,
  pageWith,
  staffTokenBlock,
} from "../test/motion-browser.js";

/**
 * The image load fade as Chromium plays it from the real stylesheets (docs/design/motion.md,
 * "Images", MO13 and MO15): the LAX tokens, the staff token scope and image-fade.css, with the
 * `opacity-100` utility as Tailwind 4 builds it (in `@layer utilities`). Each case draws images the
 * way `MediaImage` and the cover draw them, marks them loaded the way those components do (adding
 * `opacity-100`) and reads what the browser shows and runs. Nothing is matched against the
 * stylesheet's text, so a changed rule changes a result.
 *
 *  - First screen: a priority or eager image is visible before it loads and never fades.
 *  - Below the fold: a lazy image waits for its load, then fades in over 700ms (150ms on staff
 *    surfaces), opacity only.
 *  - JavaScript off: nothing marks an image loaded, so a lazy image is shown as it arrives.
 *  - Reduced motion: public products keep a 120ms fade; staff tools and LAX Account show it at once.
 */
const TAILWIND_UTILITY = `@layer components, utilities;
@layer utilities { .opacity-100 { opacity: 100%; } }`;
const CSS = `${LAX_SYSTEM_CSS}\n${staffTokenBlock()}\n${TAILWIND_UTILITY}\n${IMAGE_FADE_SOURCE}`;
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

type Who = "public" | "staff" | "account";
type Mode = "none" | "os-reduce" | "force-reduce" | "force-allow-os-reduce";
const WHO: Who[] = ["public", "staff", "account"];
const MODES: Mode[] = ["none", "os-reduce", "force-reduce", "force-allow-os-reduce"];

function htmlAttributes(who: Who, mode: Mode): string {
  const reduce = mode === "force-reduce" ? ' data-reduce-motion="force-reduce"' : "";
  const allow = mode === "force-allow-os-reduce" ? ' data-reduce-motion="force-allow"' : "";
  const product = who === "account" ? ' data-lax-product="account"' : "";
  return `${reduce}${allow}${product}`;
}

/** A priority image (no `loading`, as next/image draws one), an eager one and a lazy one. */
function body(who: Who): string {
  const density =
    who === "staff" ? 'data-staff-ui data-lax-density="staff"' : 'data-lax-density="client"';
  const img = (id: string, loading: string) =>
    `<img id="${id}" class="lax-image-fade" ${loading} src="${PIXEL}" alt="" width="40" height="40">`;
  return `<div ${density}>${img("priority", 'fetchpriority="high"')}${img("eager", 'loading="eager"')}${img("lazy", 'loading="lazy"')}</div>`;
}

type Seen = {
  opacity: string;
  /** Running transitions by property, with duration (ms) and easing. */
  running: Record<string, { duration: number; easing: string }>;
};

/** What an image shows now, and the transitions running on it. */
function seen(page: Page, id: string): Promise<Seen> {
  return page.evaluate((name) => {
    const el = document.getElementById(name) as HTMLElement;
    const running: Record<string, { duration: number; easing: string }> = {};
    for (const animation of el.getAnimations()) {
      if (!(animation instanceof CSSTransition)) continue;
      const timing = animation.effect?.getComputedTiming();
      running[animation.transitionProperty] = {
        duration: Number(timing?.duration ?? 0),
        easing: String(timing?.easing ?? ""),
      };
    }
    return { opacity: getComputedStyle(el).opacity, running };
  }, id);
}

/** The component marks every image loaded. */
const markLoaded = (page: Page) =>
  page.evaluate(() => {
    for (const img of document.querySelectorAll("img")) img.classList.add("opacity-100");
  });

const finishAll = (page: Page) =>
  page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.finish();
  });

/** The fade a lazy image plays when it loads, for this audience and motion setting (ms). */
function expectedFade(who: Who, mode: Mode): number {
  const reduced = mode === "os-reduce" || mode === "force-reduce";
  if (!reduced) return who === "staff" ? 150 : 700;
  return who === "public" ? 120 : 0;
}

/** `it`, skipped when this machine has no Chromium (CI requires one). */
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

async function open(who: Who, mode: Mode): Promise<Page> {
  return pageWith(browser, {
    css: CSS,
    body: body(who),
    htmlAttributes: htmlAttributes(who, mode),
    reducedMotion:
      mode === "os-reduce" || mode === "force-allow-os-reduce" ? "reduce" : "no-preference",
  });
}

describe("first-screen images appear at once", () => {
  for (const who of WHO) {
    for (const mode of MODES) {
      for (const id of ["priority", "eager"] as const) {
        it(`${who}, ${mode}: a ${id} image is visible before it loads and never fades`, async () => {
          const page = await open(who, mode);
          try {
            expect(await seen(page, id)).toEqual({ opacity: "1", running: {} });
            await markLoaded(page);
            expect(await seen(page, id)).toEqual({ opacity: "1", running: {} });
          } finally {
            await page.close();
          }
        });
      }
    }
  }
});

describe("below-the-fold images fade in once loaded", () => {
  for (const who of WHO) {
    for (const mode of MODES) {
      it(`${who}, ${mode}: a lazy image waits, then fades in on opacity only`, async () => {
        const page = await open(who, mode);
        try {
          expect((await seen(page, "lazy")).opacity).toBe("0");
          await markLoaded(page);
          const fade = expectedFade(who, mode);
          const now = await seen(page, "lazy");
          if (fade === 0) {
            expect(now).toEqual({ opacity: "1", running: {} });
          } else {
            expect(now.running).toEqual({
              opacity: {
                duration: fade,
                easing:
                  who === "staff" && fade === 150
                    ? "cubic-bezier(0.2, 0, 0, 1)"
                    : "cubic-bezier(0, 0, 0, 1)",
              },
            });
          }
          await finishAll(page);
          expect((await seen(page, "lazy")).opacity).toBe("1");
        } finally {
          await page.close();
        }
      });
    }
  }
});

describe("the frame's preview goes once the picture is opaque", () => {
  const FRAME = (who: Who) => {
    const density =
      who === "staff" ? 'data-staff-ui data-lax-density="staff"' : 'data-lax-density="client"';
    return `<div ${density}><div id="frame" class="lax-frame" style="background-image:url(${PIXEL});background-color:#112233"><img id="lazy" class="lax-image-fade" loading="lazy" src="${PIXEL}" alt="" width="40" height="40"></div></div>`;
  };
  const frameBackground = (page: Page) =>
    page.evaluate(() => {
      const style = getComputedStyle(document.getElementById("frame") as HTMLElement);
      return { image: style.backgroundImage, color: style.backgroundColor };
    });

  for (const who of WHO) {
    for (const mode of MODES) {
      it(`${who}, ${mode}: loaded -> frame has no background (after the fade)`, async () => {
        const page = await pageWith(browser, {
          css: CSS,
          body: FRAME(who),
          htmlAttributes: htmlAttributes(who, mode),
          reducedMotion:
            mode === "os-reduce" || mode === "force-allow-os-reduce" ? "reduce" : "no-preference",
        });
        try {
          const before = await frameBackground(page);
          expect(before.image).toContain("url(");
          expect(before.color).toBe("rgb(17, 34, 51)");
          await markLoaded(page);
          const after = await frameBackground(page);
          if (expectedFade(who, mode) === 0) {
            expect(after).toEqual({ image: "none", color: "rgba(0, 0, 0, 0)" });
          } else {
            // The picture is still fading in, so what it fades over stays.
            expect(after.image).toContain("url(");
            await finishAll(page);
            expect(await frameBackground(page)).toEqual({
              image: "none",
              color: "rgba(0, 0, 0, 0)",
            });
          }
        } finally {
          await page.close();
        }
      });
    }
  }
});

describe("the frame's preview is centred and covers, like the picture over it", () => {
  it("background-position 50% 50%, no-repeat, cover", async () => {
    const page = await pageWith(browser, {
      css: CSS,
      body: `<div id="frame" class="lax-frame" style="width:80px;height:100px;background-image:url(${PIXEL})"><img id="pic" class="lax-image-fade" src="${PIXEL}" alt=""></div>`,
      htmlAttributes: "",
      reducedMotion: "no-preference",
    });
    try {
      const style = await page.evaluate(() => {
        const s = getComputedStyle(document.getElementById("frame") as HTMLElement);
        return {
          position: s.backgroundPosition,
          repeat: s.backgroundRepeat,
          size: s.backgroundSize,
          fit: getComputedStyle(document.getElementById("pic") as HTMLElement).objectFit,
        };
      });
      expect(style).toEqual({
        position: "50% 50%",
        repeat: "no-repeat",
        size: "cover",
        fit: "cover",
      });
    } finally {
      await page.close();
    }
  });

  it("an eager picture that has loaded -> frame has no background at once", async () => {
    const page = await pageWith(browser, {
      css: CSS,
      body: `<div id="frame" class="lax-frame" style="background-image:url(${PIXEL});background-color:#112233"><img id="eager" class="lax-image-fade" loading="eager" src="${PIXEL}" alt="" width="40" height="40"></div>`,
      htmlAttributes: "",
      reducedMotion: "no-preference",
    });
    try {
      await markLoaded(page);
      const frame = await page.evaluate(() => {
        const el = document.getElementById("frame") as HTMLElement;
        const style = getComputedStyle(el);
        return {
          image: style.backgroundImage,
          color: style.backgroundColor,
          transitions: el.getAnimations().length,
        };
      });
      expect(frame).toEqual({ image: "none", color: "rgba(0, 0, 0, 0)", transitions: 0 });
    } finally {
      await page.close();
    }
  });
});

describe("JavaScript off", () => {
  it("a lazy image is shown as it arrives: nothing waits for a load mark that never comes", async () => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.setContent(
        `<!doctype html><html><head><style>${CSS}</style></head><body>${body("public")}</body></html>`,
      );
      for (const id of ["priority", "eager", "lazy"]) {
        expect(await seen(page, id)).toEqual({ opacity: "1", running: {} });
      }
    } finally {
      await context.close();
    }
  });
});

describe("the frame without JavaScript", () => {
  it("drops its preview and plate, so a contained or transparent picture does not sit on them", async () => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.setContent(
        `<!doctype html><html><head><style>${CSS}</style></head><body><div id="frame" class="lax-frame" style="background-image:url(${PIXEL});background-color:#112233"><img class="lax-image-fade" loading="lazy" src="${PIXEL}" alt="" width="40" height="40"></div></body></html>`,
      );
      const frame = await page.evaluate(() => {
        const style = getComputedStyle(document.getElementById("frame") as HTMLElement);
        return { image: style.backgroundImage, color: style.backgroundColor };
      });
      expect(frame).toEqual({ image: "none", color: "rgba(0, 0, 0, 0)" });
    } finally {
      await context.close();
    }
  });
});

describe("older browsers without allow-discrete", () => {
  // Chromium here knows `allow-discrete`, so an old engine cannot be run; read the rules instead.
  const css = IMAGE_FADE_SOURCE.replace(/\/\*[\s\S]*?\*\//g, "");
  const supportsStart = css.indexOf("@supports (transition-behavior: allow-discrete)");
  const supportsBlock = css.slice(supportsStart, css.indexOf("@media (scripting: none)"));
  const NOT_LAZY = '.lax-frame:has(> .lax-image-fade:not([loading="lazy"]).opacity-100)';
  const LAZY = '.lax-frame:has(> .lax-image-fade[loading="lazy"].opacity-100)';

  it("clears a non-lazy frame outside @supports, with no transition", () => {
    const at = css.indexOf(NOT_LAZY);
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(supportsStart);
    const rule = css.slice(at, css.indexOf("}", at));
    expect(rule).toContain("background-image: none !important");
    expect(rule).not.toContain("allow-discrete");
    expect(rule).not.toContain("transition");
  });

  it("clears a lazy frame only inside @supports (transition-behavior: allow-discrete)", () => {
    expect(supportsStart).toBeGreaterThan(-1);
    expect(supportsBlock).toContain(LAZY);
    expect(supportsBlock).toContain("transition-behavior: allow-discrete");
    expect(css.replace(supportsBlock, "")).not.toContain(LAZY);
  });
});
