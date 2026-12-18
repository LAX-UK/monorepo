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
 * What the browser does with the native disclosure (`details[data-slot="disclosure"]`), from the
 * real stylesheets: the open fade on `::details-content` and who gets it.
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

const item = (id: string, open = false, name = "") =>
  `<details data-slot="disclosure" id="${id}"${open ? " open" : ""}${name ? ` name="${name}"` : ""}>` +
  `<summary id="${id}-s">Question ${id}</summary><div>Answer ${id} marmalade${id}</div></details>`;

type Who = "public" | "staff" | "account";
async function load(
  body: string,
  options: { who?: Who; reduce?: boolean; force?: "force-reduce" } = {},
) {
  const staff = options.who === "staff";
  const shell = staff ? '<div data-lax-density="staff">' : '<div data-lax-density="client">';
  return pageWith(browser, {
    css: CSS,
    body: `${shell}${body}</div>`,
    htmlAttributes:
      (options.force ? ` data-reduce-motion="${options.force}"` : "") +
      (options.who === "account" ? ' data-lax-product="account"' : ""),
    reducedMotion: options.reduce ? "reduce" : "no-preference",
  });
}

/**
 * Presses the summary the way a user does (focus, then click) and reads the answer's style in the
 * same task: a fade that runs reads below its end value, one that does not reads the end at once.
 */
async function openAndRead(page: Page, id: string, focus = true) {
  return page.evaluate(
    ({ i, f }) => {
      const s = document.getElementById(`${i}-s`) as HTMLElement;
      if (f) s.focus();
      s.click();
      const style = getComputedStyle(
        document.getElementById(i) as HTMLElement,
        "::details-content",
      );
      return {
        opacity: Number(style.opacity),
        lifted: style.translate !== "none" && style.translate !== "0px",
      };
    },
    { i: id, f: focus },
  );
}

describe("native disclosure motion in a real browser", () => {
  it("fades the answer in when the reader opens it", async () => {
    const page = await load(item("a"));
    try {
      expect(await openAndRead(page, "a")).toEqual({
        opacity: 0,
        lifted: true,
      });
    } finally {
      await page.close();
    }
  });

  it("plays nothing for a panel open at load or one opened without focus on its summary", async () => {
    const page = await load(item("a", true) + item("b"));
    try {
      const atLoad = await page.evaluate(() =>
        Number(
          getComputedStyle(document.getElementById("a") as HTMLElement, "::details-content")
            .opacity,
        ),
      );
      expect(atLoad).toBe(1);
      expect(await openAndRead(page, "b", false)).toEqual({
        opacity: 1,
        lifted: false,
      });
    } finally {
      await page.close();
    }
  });

  it("fades only, with no lift, on a staff page", async () => {
    const page = await load(item("a"), { who: "staff" });
    try {
      expect(await openAndRead(page, "a")).toEqual({
        opacity: 0,
        lifted: false,
      });
    } finally {
      await page.close();
    }
  });

  it("keeps a short fade without lift for public products under reduced motion", async () => {
    for (const options of [{ reduce: true }, { force: "force-reduce" as const }]) {
      const page = await load(item("a"), options);
      try {
        const read = await openAndRead(page, "a");
        expect(read.opacity).toBeLessThan(1);
        expect(read.lifted).toBe(false);
      } finally {
        await page.close();
      }
    }
  });

  it("plays nothing under reduced motion on staff pages and LAX Account", async () => {
    for (const options of [
      { who: "staff" as const, reduce: true },
      { who: "account" as const, reduce: true },
      { who: "staff" as const, force: "force-reduce" as const },
      { who: "account" as const, force: "force-reduce" as const },
    ]) {
      const page = await load(item("a"), options);
      try {
        expect(await openAndRead(page, "a")).toEqual({
          opacity: 1,
          lifted: false,
        });
      } finally {
        await page.close();
      }
    }
  });

  it("keeps the rise when reduced motion is force-allowed", async () => {
    const page = await load(item("a"), {
      reduce: true,
      force: "force-allow" as never,
    });
    try {
      expect(await openAndRead(page, "a")).toEqual({
        opacity: 0,
        lifted: true,
      });
    } finally {
      await page.close();
    }
  });

  it("closes with no transition: the answer is at opacity 0 at once", async () => {
    const page = await load(item("a", true));
    try {
      const read = await page.evaluate(() => {
        const s = document.getElementById("a-s") as HTMLElement;
        s.focus();
        s.click();
        const style = getComputedStyle(
          document.getElementById("a") as HTMLElement,
          "::details-content",
        );
        return {
          open: (document.getElementById("a") as HTMLDetailsElement).open,
          opacity: Number(style.opacity),
          duration: style.transitionDuration,
        };
      });
      expect(read.open).toBe(false);
      expect(read.opacity).toBe(0);
      expect(read.duration.split(",").every((d) => Number.parseFloat(d) === 0)).toBe(true);
    } finally {
      await page.close();
    }
  });

  it("does not replay the fade when focus returns to an open summary", async () => {
    const page = await load(item("a") + item("b"));
    try {
      await openAndRead(page, "a");
      const read = await page.evaluate(async () => {
        const details = document.getElementById("a") as HTMLElement;
        // Let the running fade finish (the longest token is well under 400ms).
        await new Promise((r) => setTimeout(r, 400));
        (document.getElementById("b-s") as HTMLElement).focus();
        (document.getElementById("a-s") as HTMLElement).focus();
        const style = getComputedStyle(details, "::details-content");
        return {
          opacity: Number(style.opacity),
          running: document.getAnimations().length,
        };
      });
      expect(read).toEqual({ opacity: 1, running: 0 });
    } finally {
      await page.close();
    }
  });

  it("fades the answer in when the reader opens it from the keyboard (Enter)", async () => {
    const page = await load(item("a"));
    try {
      await page.focus("#a-s");
      await page.keyboard.press("Enter");
      const opacity = await page.evaluate(() =>
        Number(
          getComputedStyle(document.getElementById("a") as HTMLElement, "::details-content")
            .opacity,
        ),
      );
      expect(
        await page.evaluate(() => (document.getElementById("a") as HTMLDetailsElement).open),
      ).toBe(true);
      expect(opacity).toBeLessThan(1);
    } finally {
      await page.close();
    }
  });

  it("times the fade by the enter token (staff included) and the reduced fade by the fade token", async () => {
    const read = async (page: Page) => {
      await page.focus("#a-s");
      return page.evaluate(() => {
        const details = document.getElementById("a") as HTMLElement;
        const toMs = (v: string) => {
          const t = v.trim();
          return t.endsWith("ms") ? Number.parseFloat(t) : Number.parseFloat(t) * 1000;
        };
        const root = getComputedStyle(details);
        const style = getComputedStyle(details, "::details-content");
        // Transition is declared only while the summary is focused (it is).
        (document.getElementById("a-s") as HTMLElement).click();
        const durations = getComputedStyle(details, "::details-content")
          .transitionDuration.split(",")
          .map(toMs);
        return {
          enter: toMs(root.getPropertyValue("--lax-motion-enter")),
          fade: toMs(root.getPropertyValue("--lax-motion-fade")),
          durations,
          probe: style.opacity,
        };
      });
    };
    for (const [options, token] of [
      [{}, "enter"],
      [{ who: "staff" as const }, "enter"],
      [{ reduce: true }, "fade"],
      [{ force: "force-reduce" as const }, "fade"],
    ] as const) {
      const page = await load(item("a"), options);
      try {
        const r = await read(page);
        expect(r[token]).toBeGreaterThan(0);
        expect(r.durations.every((d) => d === r[token])).toBe(true);
      } finally {
        await page.close();
      }
    }
  });
});
