import type { Browser, Page } from "@playwright/test";
import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, it as baseIt, beforeAll, describe, expect } from "vitest";
import { compileKitCss } from "../test/kit-css.js";
import { launch, pageWith } from "../test/motion-browser.js";
import { Checkbox } from "./checkbox.js";
import { LaxDensityProvider } from "./density.js";
import { DenseDialog } from "./dialog-dense.js";
import { DrawerPanel } from "./drawer-panel.js";
import { Menu, MenuContent, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "./menu.js";
import { Radio, RadioGroup } from "./radio-group.js";

/**
 * The radio group, the dense dialog, the side panel and the menu's radio items as Chromium lays
 * them out from the kit's real utilities (compiled by Tailwind from the component files, over the
 * real LAX tokens). Portalled layers are rendered in jsdom and their markup is measured in the
 * browser, so a changed class changes the result.
 */
const KIT_FILES = [
  "control-box.ts",
  "checkbox.tsx",
  "radio-group.tsx",
  "dialog-dense.tsx",
  "drawer.tsx",
  "drawer-panel.tsx",
  "menu.tsx",
  "scrim.tsx",
  "button-variants.ts",
  "button.tsx",
];

const it = ((name: string, fn: () => Promise<void>, timeout?: number) =>
  baseIt(
    name,
    async (ctx) => {
      if (!available) return ctx.skip();
      await fn();
    },
    timeout ?? 30_000,
  )) as typeof baseIt;

let browser: Browser;
let available = false;
let css = "";
beforeAll(async () => {
  const launched = await launch();
  available = launched !== null;
  browser = launched as Browser;
  if (available) css = await compileKitCss(KIT_FILES);
}, 120_000);
afterAll(async () => {
  if (available) await browser.close();
});

type Density = "staff" | "client";
const DENSITIES: Density[] = ["staff", "client"];

/** Opens `body` in a page at `width`. */
const open = (body: string, width = 1280): Promise<Page> =>
  pageWith(browser, { css, body, width, reducedMotion: "reduce" });

/** The markup of whatever a render left in the document (portalled layers included). */
function renderedBody(ui: React.ReactElement): string {
  document.body.innerHTML = "";
  render(ui);
  return document.body.innerHTML;
}

describe("radio and checkbox share one box", () => {
  const markup = (density: Density) =>
    renderToStaticMarkup(
      <div data-lax-density={density} style={{ display: "flex", gap: 12, padding: 16 }}>
        <Checkbox aria-label="box" />
        <Checkbox aria-label="box on" defaultChecked />
        <Checkbox aria-label="box off" disabled />
        <RadioGroup aria-label="group" defaultValue="b">
          <Radio value="a" aria-label="round" />
          <Radio value="b" aria-label="round on" />
          <Radio value="c" aria-label="round off" disabled />
        </RadioGroup>
      </div>,
    );

  const read = (page: Page, label: string) =>
    page.evaluate((name) => {
      const el = document.querySelector(`[aria-label="${name}"]`) as HTMLElement;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        width: r.width,
        height: r.height,
        borderWidth: s.borderTopWidth,
        borderColor: s.borderTopColor,
        background: s.backgroundColor,
        radius: Number.parseFloat(s.borderTopLeftRadius),
      };
    }, label);

  for (const density of DENSITIES) {
    it(`are the same size and edge at ${density} density, round and square`, async () => {
      const page = await open(markup(density));
      const size = density === "client" ? 20 : 16;
      const box = await read(page, "box");
      const round = await read(page, "round");
      expect(box.width).toBe(size);
      expect(round.width).toBe(size);
      expect(round.height).toBe(size);
      expect(round.borderWidth).toBe(box.borderWidth);
      expect(round.borderColor).toBe(box.borderColor);
      expect(round.background).toBe(box.background);
      expect(round.radius).toBeGreaterThanOrEqual(size / 2);
      expect(box.radius).toBeLessThan(size / 2);
      await page.close();
    });

    it(`draw ink edge when chosen and the same disabled look at ${density} density`, async () => {
      const page = await open(markup(density));
      const boxOn = await read(page, "box on");
      const roundOn = await read(page, "round on");
      const boxOff = await read(page, "box off");
      const roundOff = await read(page, "round off");
      // The checkbox fills with ink; the radio keeps the surface and takes the ink edge.
      expect(roundOn.borderColor).toBe(boxOn.borderColor);
      expect(roundOn.borderColor).not.toBe((await read(page, "round")).borderColor);
      expect(roundOff.borderColor).toBe(boxOff.borderColor);
      expect(roundOff.background).toBe(boxOff.background);
      // The dot is 8px (10px for clients) and sits centred in the circle.
      const dot = await page.evaluate(() => {
        const radio = document.querySelector('[aria-label="round on"]') as HTMLElement;
        const mark = radio.firstElementChild as HTMLElement;
        const a = radio.getBoundingClientRect();
        const b = mark.getBoundingClientRect();
        return {
          size: b.width,
          dx: b.x + b.width / 2 - (a.x + a.width / 2),
          dy: b.y + b.height / 2 - (a.y + a.height / 2),
        };
      });
      expect(dot.size).toBe(density === "client" ? 10 : 8);
      expect(Math.abs(dot.dx)).toBeLessThan(0.51);
      expect(Math.abs(dot.dy)).toBeLessThan(0.51);
      await page.close();
    });
  }

  it("show the same focus ring from the keyboard", async () => {
    const page = await open(markup("staff"));
    // The markup is static (no roving focus), so each control is focused in turn after a key
    // press, which is what makes the browser draw the keyboard ring.
    const ringOn = async (label: string) => {
      await page.keyboard.press("Tab");
      return page.evaluate((name) => {
        const el = document.querySelector(`[aria-label="${name}"]`) as HTMLElement;
        el.focus();
        const s = getComputedStyle(el);
        return {
          focused: document.activeElement === el,
          width: s.outlineWidth,
          style: s.outlineStyle,
          offset: s.outlineOffset,
          color: s.outlineColor,
        };
      }, label);
    };
    const box = await ringOn("box");
    const round = await ringOn("round on");
    expect(box.focused).toBe(true);
    expect(round.focused).toBe(true);
    expect(box.style).toBe("solid");
    expect(box.width).toBe("2px");
    expect(round).toEqual(box);
    await page.close();
  });
});

describe("dense dialog", () => {
  const dialog = (size: "sm" | "md" | "lg") =>
    renderedBody(
      <DenseDialog
        open
        onOpenChange={() => {}}
        title="Refund £20.00?"
        description="It cannot be undone."
        size={size}
        footer={<button type="button">Confirm</button>}
      >
        <p>Body</p>
      </DenseDialog>,
    );

  const measure = (page: Page) =>
    page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]') as HTMLElement;
      const r = dlg.getBoundingClientRect();
      const px = (el: Element | null, prop: string) =>
        Number.parseFloat(getComputedStyle(el as Element).getPropertyValue(prop));
      const title = dlg.querySelector("h2");
      const description = dlg.querySelector("p");
      const footer = (dlg.querySelector("button") as HTMLElement).parentElement;
      return {
        width: r.width,
        centre: r.x + r.width / 2,
        middle: r.y + r.height / 2,
        titleSize: px(title, "font-size"),
        descriptionSize: px(description, "font-size"),
        headerPadding: px(title?.parentElement ?? null, "padding-left"),
        footerDirection: getComputedStyle(footer as Element).flexDirection,
        footerPadding: px(footer, "padding-left"),
        viewport: window.innerWidth,
      };
    });

  for (const [size, wide] of [
    ["sm", 440],
    ["md", 560],
    ["lg", 960],
  ] as const) {
    it(`dense-${size} is ${wide}px wide and centred at 1280px`, async () => {
      const page = await open(dialog(size));
      const m = await measure(page);
      expect(m.width).toBe(wide);
      expect(m.centre).toBe(640);
      expect(m.titleSize).toBe(16);
      expect(m.descriptionSize).toBe(13);
      expect(m.headerPadding).toBe(20);
      expect(m.footerPadding).toBe(20);
      expect(m.footerDirection).toBe("row");
      await page.close();
    });

    it(`dense-${size} is the screen less a 16px margin each side at 375px, centred, never a bottom sheet`, async () => {
      const page = await open(dialog(size), 375);
      const m = await measure(page);
      expect(m.width).toBe(343);
      expect(m.centre).toBe(187.5);
      expect(m.middle).toBeCloseTo(400, 0);
      expect(m.footerDirection).toBe("column-reverse");
      await page.close();
    });
  }
});

describe("side panel", () => {
  const panel = (size: "md" | "lg") =>
    renderedBody(
      <DrawerPanel
        open
        onOpenChange={() => {}}
        title="Invoice 1042"
        description="Ada Lovelace"
        size={size}
        actions={<button type="button">Action</button>}
        footer={<button type="button">Save</button>}
      >
        <p>Body</p>
      </DrawerPanel>,
    );

  const measure = (page: Page) =>
    page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]') as HTMLElement;
      const r = dlg.getBoundingClientRect();
      const header = dlg.querySelector("header") as HTMLElement;
      const title = dlg.querySelector("h2") as HTMLElement;
      const action = [...dlg.querySelectorAll("button")].find(
        (b) => b.textContent === "Action",
      ) as HTMLElement;
      const body = dlg.querySelector("section") as HTMLElement;
      return {
        left: r.x,
        right: r.x + r.width,
        width: r.width,
        height: r.height,
        viewportHeight: window.innerHeight,
        headerPadding: Number.parseFloat(getComputedStyle(header).paddingLeft),
        bodyPadding: Number.parseFloat(getComputedStyle(body).paddingLeft),
        actionBelowTitle:
          action.getBoundingClientRect().top >= title.getBoundingClientRect().bottom,
      };
    });

  for (const [size, wide] of [
    ["md", 480],
    ["lg", 640],
  ] as const) {
    it(`dense-${size} is ${wide}px from the right edge at 1280px, with its actions beside Close`, async () => {
      const page = await open(panel(size));
      const m = await measure(page);
      expect(m.width).toBe(wide);
      expect(m.right).toBe(1280);
      expect(m.height).toBe(m.viewportHeight);
      expect(m.headerPadding).toBe(20);
      expect(m.bodyPadding).toBe(20);
      expect(m.actionBelowTitle).toBe(false);
      await page.close();
    });

    it(`dense-${size} is full width at 375px, with its actions on their own row`, async () => {
      const page = await open(panel(size), 375);
      const m = await measure(page);
      expect(m.width).toBe(375);
      expect(m.left).toBe(0);
      expect(m.actionBelowTitle).toBe(true);
      await page.close();
    });
  }
});

describe("menu radio items", () => {
  for (const density of DENSITIES) {
    it(`draw the dot inside the 32px start inset, vertically centred, at ${density} density`, async () => {
      const bodyMarkup = renderedBody(
        <div data-lax-density={density}>
          <LaxDensityProvider density={density}>
            <Menu defaultOpen>
              <MenuTrigger>Account</MenuTrigger>
              <MenuContent>
                <MenuRadioGroup aria-label="Theme" value="dark">
                  <MenuRadioItem value="light">Light</MenuRadioItem>
                  <MenuRadioItem value="dark">Dark</MenuRadioItem>
                </MenuRadioGroup>
              </MenuContent>
            </Menu>
          </LaxDensityProvider>
        </div>,
      );
      const page = await open(bodyMarkup);
      const m = await page.evaluate(() => {
        const item = document.querySelector(
          '[role="menuitemradio"][aria-checked="true"]',
        ) as HTMLElement;
        const dot = item.querySelector("svg") as SVGElement;
        const i = item.getBoundingClientRect();
        const d = dot.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(item.lastChild as Node);
        const t = range.getBoundingClientRect();
        return {
          dotSize: d.width,
          dotLeft: d.left - i.left,
          dotRight: d.right - i.left,
          textLeft: t.left - i.left,
          dotMiddle: d.top + d.height / 2 - (i.top + i.height / 2),
          itemHeight: i.height,
        };
      });
      expect(m.dotSize).toBe(8);
      expect(m.dotLeft).toBeGreaterThanOrEqual(8);
      expect(m.dotRight).toBeLessThanOrEqual(24);
      expect(m.textLeft).toBe(32);
      expect(Math.abs(m.dotMiddle)).toBeLessThan(0.6);
      expect(m.itemHeight).toBe(density === "client" ? 36 : 32);
      await page.close();
    });
  }
});
