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
 * real stylesheets: the open fade on `::details-content`, who gets it, one open at a time through
 * `name`.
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

describe("native disclosure in a real browser", () => {
  it("fades the answer in when the reader opens it", async () => {
    const page = await load(item("a"));
    try {
      expect(await openAndRead(page, "a")).toEqual({ opacity: 0, lifted: true });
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
      expect(await openAndRead(page, "b", false)).toEqual({ opacity: 1, lifted: false });
    } finally {
      await page.close();
    }
  });

  it("fades only, with no lift, on a staff page", async () => {
    const page = await load(item("a"), { who: "staff" });
    try {
      expect(await openAndRead(page, "a")).toEqual({ opacity: 0, lifted: false });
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
        expect(await openAndRead(page, "a")).toEqual({ opacity: 1, lifted: false });
      } finally {
        await page.close();
      }
    }
  });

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
