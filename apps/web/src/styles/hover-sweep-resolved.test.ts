// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Browser, chromium } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * What Chromium resolves for the hover sweep (hover-sweep.css): the real stylesheet on parts that
 * carry one hover class, two of them, or a colour class with `hover:opacity-80`. Nothing is matched
 * against the CSS text, so a rule that overwrites another's `transition-property` shows here.
 */
const SWEEP = readFileSync(join(import.meta.dirname, "hover-sweep.css"), "utf8");

async function launch(): Promise<Browser | null> {
  try {
    return await chromium.launch();
  } catch (error) {
    const fallback = "/opt/pw-browsers/chromium";
    if (existsSync(fallback)) return chromium.launch({ executablePath: fallback });
    if (process.env.LAX_REQUIRE_CHROMIUM === "1") throw error;
    return null;
  }
}

const TOKENS = ":root{--lax-motion-hover:150ms;--lax-ease-out:cubic-bezier(0.2,0,0,1)}";

let browser: Browser | null = null;
beforeAll(async () => {
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
});

async function resolved(classes: string[], htmlAttributes = ""): Promise<string[]> {
  const page = await (browser as Browser).newPage();
  try {
    const parts = classes.map((cls, i) => `<a id="p${i}" class="${cls}">x</a>`).join("");
    await page.setContent(
      `<!doctype html><html ${htmlAttributes}><head><style>${TOKENS}\n${SWEEP}</style></head><body>${parts}</body></html>`,
    );
    return await page.evaluate(
      (count) =>
        Array.from({ length: count }, (_, i) => {
          const style = getComputedStyle(document.getElementById(`p${i}`) as Element);
          return `${style.transitionProperty}|${style.transitionDuration}`;
        }),
      classes.length,
    );
  } finally {
    await page.close();
  }
}

const COLOURS = "color, background-color, border-color, text-decoration-color";

describe("hover sweep resolved in Chromium", () => {
  it("fades every colour property on a part that carries one colour class", async (ctx) => {
    if (!browser) return ctx.skip();
    const [text, bg, border] = await resolved([
      "hover:text-lax-fg",
      "hover:bg-lax-hover",
      "hover:border-lax-control-edge-hover",
    ]);
    for (const value of [text, bg, border]) expect(value).toBe(`${COLOURS}|0.15s`);
  });

  it("fades text and background together on a part that carries both classes", async (ctx) => {
    if (!browser) return ctx.skip();
    const [both] = await resolved(["hover:text-lax-fg hover:bg-lax-hover"]);
    expect(both).toBe(`${COLOURS}|0.15s`);
  });

  it("fades opacity alone on a part that carries only hover:opacity-80", async (ctx) => {
    if (!browser) return ctx.skip();
    const [opacity] = await resolved(["hover:opacity-80"]);
    expect(opacity).toBe("opacity|0.15s");
  });

  it("fades colour and opacity together on a part that carries a colour class and hover:opacity-80", async (ctx) => {
    if (!browser) return ctx.skip();
    const [both] = await resolved(["hover:opacity-80 hover:text-link"]);
    expect(both).toBe(`${COLOURS}, opacity|0.15s`);
  });

  it("leaves a part with a transition of its own alone, and staff pages", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await browser.newPage();
    try {
      await page.setContent(
        `<!doctype html><html><head><style>${TOKENS}\n@layer utilities{.transition-opacity{transition-property:opacity;transition-duration:300ms}}\n${SWEEP}</style></head><body><a id="own" class="hover:text-lax-fg transition-opacity">x</a><div data-lax-density="staff"></div><a id="staff" class="hover:text-lax-fg">x</a></body></html>`,
      );
      const read = (id: string) =>
        page.evaluate((el) => {
          const style = getComputedStyle(document.getElementById(el) as Element);
          return `${style.transitionProperty}|${style.transitionDuration}`;
        }, id);
      expect(await read("own")).toBe("opacity|0.3s");
      expect(await read("staff")).toBe("all|0s");
    } finally {
      await page.close();
    }
  });
});
