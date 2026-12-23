import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser } from "@playwright/test";
import { afterAll, it as baseIt, beforeAll, describe, expect } from "vitest";
import {
  LAX_SYSTEM_CSS,
  MOTION_SOURCE,
  launch,
  pageWith,
  resolveAnimation,
  staffTokenBlock,
} from "../test/motion-browser.js";

/**
 * What the browser resolves for the phone bottom sheet (docs/design/motion-coverage.md, MC6): the
 * kit's tokens, motion.css and bottom-sheet.css, then vaul's own stylesheet last, as vaul writes
 * it into <head> at run time, so a rule that fails to outrank vaul's shows as vaul's 500ms.
 */
const here = dirname(fileURLToPath(import.meta.url));
const BOTTOM_SHEET_SOURCE = readFileSync(resolve(here, "bottom-sheet.css"), "utf8");

/** vaul's stylesheet as the installed version inserts it. */
function vaulCss(): string {
  const entry = createRequire(import.meta.url).resolve("vaul");
  const source = readFileSync(entry, "utf8");
  const literal = /__insertCSS\(("(?:[^"\\]|\\.)*")\)/.exec(source);
  if (!literal) throw new Error("vaul's inserted stylesheet not found");
  return JSON.parse(literal[1] as string) as string;
}

const CSS = `${LAX_SYSTEM_CSS}\n${staffTokenBlock()}\n${MOTION_SOURCE}\n${BOTTOM_SHEET_SOURCE}\n${vaulCss()}`;

type Who = "public" | "staff" | "account";
type Mode = "none" | "os-reduce" | "force-reduce" | "force-allow-os-reduce";
const WHO: Who[] = ["public", "staff", "account"];
const MODES: Mode[] = ["none", "os-reduce", "force-reduce", "force-allow-os-reduce"];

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
  await browser?.close();
});

function htmlAttributes(who: Who, mode: Mode): string {
  const reduce = mode === "force-reduce" ? ' data-reduce-motion="force-reduce"' : "";
  const allow = mode === "force-allow-os-reduce" ? ' data-reduce-motion="force-allow"' : "";
  const product = who === "account" ? ' data-lax-product="account"' : "";
  return `${reduce}${allow}${product}`;
}

/** The sheet and its scrim as vaul renders them (no snap points, from the bottom). */
function parts(state: "open" | "closed"): string {
  return `<div data-probe="sheet-${state}" data-vaul-drawer data-vaul-snap-points="false" data-vaul-drawer-direction="bottom" data-state="${state}"></div>
<div data-probe="scrim-${state}" data-vaul-overlay data-vaul-snap-points="false" data-state="${state}"></div>`;
}

function shell(who: Who): string {
  return who === "staff"
    ? '<div data-staff-ui data-lax-density="staff"></div>'
    : '<div data-lax-density="client"></div>';
}

type Expected = { name: string; duration: number };
const NONE: Expected = { name: "none", duration: 0 };

/** The design, written out per audience and motion preference. */
function expected(
  part: "sheet" | "scrim",
  who: Who,
  mode: Mode,
  direction: "in" | "out",
): Expected {
  const reduced = mode === "os-reduce" || mode === "force-reduce";
  if (reduced) {
    if (who !== "public") return NONE;
    return {
      name:
        part === "scrim" ? (direction === "in" ? "fadeIn" : "fadeOut") : `lax-fade-${direction}`,
      duration: 120,
    };
  }
  if (who === "staff") {
    // The staff token scope names the vaul sheet and scrim: the sheet only fades (enter 150ms,
    // exit 100ms) and its scrim runs the staff panel tokens (200ms, 150ms).
    if (part === "scrim") {
      return {
        name: direction === "in" ? "fadeIn" : "fadeOut",
        duration: direction === "in" ? 200 : 150,
      };
    }
    return { name: `lax-fade-${direction}`, duration: direction === "in" ? 150 : 100 };
  }
  const duration = direction === "in" ? 260 : 180;
  if (part === "scrim") return { name: direction === "in" ? "fadeIn" : "fadeOut", duration };
  return { name: direction === "in" ? "slideFromBottom" : "slideToBottom", duration };
}

describe("phone bottom sheet resolved in Chromium", () => {
  for (const who of WHO) {
    for (const mode of MODES) {
      it(`${who}, motion preference: ${mode}`, async () => {
        const page = await pageWith(browser, {
          css: CSS,
          body: `${shell(who)}${parts("open")}${parts("closed")}`,
          htmlAttributes: htmlAttributes(who, mode),
          reducedMotion:
            mode === "os-reduce" || mode === "force-allow-os-reduce" ? "reduce" : "no-preference",
        });
        try {
          const effective: Mode = mode === "force-allow-os-reduce" ? "none" : mode;
          for (const part of ["sheet", "scrim"] as const) {
            for (const [state, direction] of [
              ["open", "in"],
              ["closed", "out"],
            ] as const) {
              const resolved = await resolveAnimation(page, `${part}-${state}`);
              expect(
                { name: resolved.name, duration: resolved.duration },
                `${part} ${state}`,
              ).toEqual(expected(part, who, effective, direction));
              // Only transform and opacity ever move.
              for (const property of resolved.properties) {
                expect(["opacity", "transform"], `${part} ${state} animates ${property}`).toContain(
                  property,
                );
              }
            }
          }
        } finally {
          await page.close();
        }
      });
    }
  }

  it("eases the public sheet in on emphasize and out on ease-in, and keeps will-change to the open sheet", async () => {
    const page = await pageWith(browser, {
      css: CSS,
      body: `${shell("public")}${parts("open")}${parts("closed")}`,
    });
    try {
      const read = (probe: string) =>
        page.evaluate((id) => {
          const style = getComputedStyle(document.querySelector(`[data-probe="${id}"]`) as Element);
          return {
            easing: style.animationTimingFunction,
            willChange: style.willChange,
            fill: style.animationFillMode,
            pointerEvents: style.pointerEvents,
          };
        }, probe);
      const open = await read("sheet-open");
      const closed = await read("sheet-closed");
      expect(open.easing).toBe("cubic-bezier(0.16, 1, 0.3, 1)");
      expect(open.willChange).toBe("transform");
      expect(closed.easing).toBe("cubic-bezier(0.3, 0, 1, 1)");
      expect(closed.willChange).toBe("auto");
      expect(closed.fill).toBe("forwards");
      expect(closed.pointerEvents).toBe("none");
      expect((await read("scrim-open")).easing).toBe("cubic-bezier(0.2, 0, 0, 1)");
    } finally {
      await page.close();
    }
  });

  it("moves the staff sheet by opacity alone, never transform", async () => {
    const page = await pageWith(browser, {
      css: CSS,
      body: `${shell("staff")}${parts("open")}${parts("closed")}`,
    });
    try {
      for (const probe of ["sheet-open", "sheet-closed"]) {
        const resolved = await resolveAnimation(page, probe);
        expect(resolved.properties, probe).toEqual(["opacity"]);
      }
    } finally {
      await page.close();
    }
  });

  it("leaves the drag to vaul: an inline transition on the sheet is not overridden", async () => {
    const page = await pageWith(browser, {
      css: CSS,
      body: `${shell("public")}<div data-probe="drag" data-vaul-drawer data-vaul-snap-points="false" data-vaul-drawer-direction="bottom" data-state="open" style="transition: transform 0.5s cubic-bezier(0.32, 0.72, 0, 1)"></div>`,
    });
    try {
      const transition = await page.evaluate(() => {
        const style = getComputedStyle(document.querySelector('[data-probe="drag"]') as Element);
        return { duration: style.transitionDuration, property: style.transitionProperty };
      });
      expect(transition).toEqual({ duration: "0.5s", property: "transform" });
    } finally {
      await page.close();
    }
  });
});
