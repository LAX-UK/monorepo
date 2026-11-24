import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LAX_FIELD_TEXT } from "@auction/branding";
import type { Browser } from "@playwright/test";
import { afterAll, it as baseIt, beforeAll, describe, expect } from "vitest";
import { LAX_SYSTEM_CSS, launch, pageWith } from "../test/motion-browser.js";

/**
 * Field text as Chromium resolves it from the real stylesheets (CSW-1): the LAX tokens and the
 * kit theme's `text-lax-field` mapping. iOS zooms the page in when a focused field's text is under
 * 16px, so on a phone or a touch screen every public and client field must resolve to 16px, while
 * a computer keeps 14px and staff density keeps 14px at every width.
 */
const here = dirname(fileURLToPath(import.meta.url));
const theme = readFileSync(resolve(here, "theme.css"), "utf8");

/**
 * The `text-lax-field` utility as Tailwind emits it from the kit theme's inline mapping: the
 * values are copied onto the utility, so each field reads the token where it sits.
 */
function fieldTextUtility(): string {
  const inline = /@theme inline\s*\{([^}]*)\}/.exec(theme)?.[1] ?? "";
  const size = /--text-lax-field:\s*([^;]+);/.exec(inline)?.[1];
  const line = /--text-lax-field--line-height:\s*([^;]+);/.exec(inline)?.[1];
  if (!size || !line) throw new Error("text-lax-field is not mapped inline in theme.css");
  return `.text-lax-field{font-size:${size};line-height:${line}}`;
}

const CSS = `${LAX_SYSTEM_CSS}\n${fieldTextUtility()}`;

const BODY = `
  <input class="text-lax-field" data-probe="none" aria-label="Email">
  <div data-lax-density="client"><input class="text-lax-field" data-probe="client" aria-label="Name"></div>
  <div data-lax-density="staff">
    <input class="text-lax-field" data-probe="staff" aria-label="Lot">
    <div data-lax-density="client"><input class="text-lax-field" data-probe="client-in-staff" aria-label="Note"></div>
  </div>`;

type Device = { name: string; width: number; touch: boolean };
const COMPUTER: Device = { name: "a computer", width: 1280, touch: false };
const PHONE: Device = { name: "a 375px phone", width: 375, touch: true };
const NARROW: Device = { name: "a narrow window", width: 375, touch: false };
const TABLET: Device = { name: "a 1024px touch screen", width: 1024, touch: true };

let browser: Browser | null = null;
beforeAll(async () => {
  browser = await launch();
}, 60_000);
afterAll(async () => {
  await browser?.close();
});
/** `it`, skipped when this machine has no Chromium (CI requires one). */
function it(name: string, fn: () => Promise<void> | void) {
  baseIt(
    name,
    async (ctx) => {
      if (!browser) return ctx.skip();
      await fn();
    },
    30_000,
  );
}

async function sizes(device: Device): Promise<Record<string, [string, string]>> {
  if (!browser) throw new Error("no browser");
  const page = await pageWith(browser, {
    css: CSS,
    body: BODY,
    width: device.width,
    touch: device.touch,
  });
  const result = await page.evaluate(() => {
    const out: Record<string, [string, string]> = {};
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-probe]"))) {
      const style = getComputedStyle(el);
      out[el.dataset.probe as string] = [style.fontSize, style.lineHeight];
    }
    return out;
  });
  await page.close();
  return result;
}

const px = (spec: { text: number; lineHeight: number }): [string, string] => [
  `${spec.text}px`,
  `${spec.lineHeight}px`,
];

describe("field text (CSW-1)", () => {
  it("is 14px on a computer, with or without client density", async () => {
    const got = await sizes(COMPUTER);
    expect(got.none).toEqual(px(LAX_FIELD_TEXT.desktop));
    expect(got.client).toEqual(px(LAX_FIELD_TEXT.desktop));
    expect(got["client-in-staff"]).toEqual(px(LAX_FIELD_TEXT.desktop));
  });

  for (const device of [PHONE, NARROW, TABLET]) {
    it(`is 16px on ${device.name} for public and client fields, so iOS does not zoom`, async () => {
      const got = await sizes(device);
      expect(got.none).toEqual(px(LAX_FIELD_TEXT.touch));
      expect(got.client).toEqual(px(LAX_FIELD_TEXT.touch));
      expect(got["client-in-staff"]).toEqual(px(LAX_FIELD_TEXT.touch));
    });
  }

  for (const device of [COMPUTER, PHONE, TABLET]) {
    it(`keeps staff density at 14px on ${device.name}`, async () => {
      const got = await sizes(device);
      expect(got.staff).toEqual(px(LAX_FIELD_TEXT.staff));
    });
  }

  baseIt("never sets touch field text under the iOS zoom threshold", () => {
    expect(LAX_FIELD_TEXT.touch.text).toBeGreaterThanOrEqual(16);
  });
});
