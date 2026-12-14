import type { Browser, Page } from "@playwright/test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, it as baseIt, beforeAll, describe, expect } from "vitest";
import { launch, pageWith } from "../test/motion-browser.js";
import { FieldRow } from "./field-row.js";
import { Field } from "./field.js";
import { TextInput } from "./input.js";
import { NativeSelect } from "./native-select.js";
import { PasswordInput } from "./password-input.js";
import { TokenInput } from "./token-input.js";

/**
 * Fields in a row, laid out by Chromium from the real `field-row.css` and the real `Field`
 * markup (rendered to HTML, so a change to either changes the result). Only the handful of
 * Tailwind utilities the parts use are supplied, in the utilities layer as Tailwind builds them;
 * the controls are plain inputs of the kit's control heights.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FIELD_ROW_CSS = readFileSync(resolve(here, "field-row.css"), "utf8");
const UTILITIES = `@layer components, utilities;
@layer utilities {
  .flex { display: flex; }
  .flex-col { flex-direction: column; }
  .items-baseline { align-items: baseline; }
  .gap-2 { gap: 0.5rem; }
  .gap-1\\.5 { gap: 0.375rem; }
  .gap-0\\.5 { gap: 0.125rem; }
  .min-w-0 { min-width: 0; }
  .flow-root { display: flow-root; }
  .mb-6 { margin-bottom: 1.5rem; }
  .space-y-3 > :not(:last-child) { margin-bottom: 0.75rem; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border-width: 0; }
  .sm\\:col-span-2 { }
  @media (min-width: 640px) { .sm\\:col-span-2 { grid-column: span 2 / span 2; } }
}
html { font-size: 16px; } body { font: 13px/20px sans-serif; }
body { margin: 0; } p { margin: 0; }
.small { font-size: 12px; line-height: 16px; }
:root { --lax-danger: #b3261e; }`;
const FORM_ERRORS_CSS = readFileSync(resolve(here, "form-errors.css"), "utf8");
const CSS = `${UTILITIES}\n${FIELD_ROW_CSS}\n${FORM_ERRORS_CSS}`;

/** `createElement` with loose typing: the cases pass props as plain records. */
const h = React.createElement as unknown as (
  type: unknown,
  props?: unknown,
  ...children: unknown[]
) => React.ReactElement;
const probe = (_id: string) => h(TextInput);

type Density = "staff" | "client";
const DENSITIES: Density[] = ["staff", "client"];
const WIDTHS = [
  { name: "desktop", width: 1280 },
  { name: "375px", width: 375 },
];

/** A page with the row inside a density shell. */
function open(row: React.ReactElement, density: Density, width: number): Promise<Page> {
  return pageWith(browser, {
    css: CSS,
    body: `<div data-lax-density="${density}" style="padding:16px">${renderToStaticMarkup(row)}</div>`,
    width,
  });
}

type Box = { top: number; left: number; bottom: number; height: number };
async function box(page: Page, selector: string): Promise<Box> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement;
    const r = el.getBoundingClientRect();
    return { top: r.top, left: r.left, bottom: r.bottom, height: r.height };
  }, selector);
}
const labelOf = (id: string) => `label[for="${id}"]`;
const controlOf = (id: string) => `[id="${id}"]`;
/** The control's slot, which starts where the row gives the control its space. */
const slotOf = (id: string) => `[data-lax-slot="control"]:has([id="${id}"])`;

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

const fieldWithHint = (id: string, extra: Record<string, unknown> = {}) =>
  h(
    Field,
    {
      id,
      label: "Label",
      optional: true,
      description: "Shown instead of the file name.",
      ...extra,
    },
    probe(id),
  );
const plainField = (id: string, extra: Record<string, unknown> = {}) =>
  h(
    Field,
    { id, label: "Type", ...extra },
    h(NativeSelect, { options: [{ value: "a", label: "A" }] }),
  );

describe("fields in a row line up", () => {
  for (const density of DENSITIES) {
    for (const { name, width } of WIDTHS) {
      it(`${density}, ${name}: one field has a hint, labels share a top and controls share a top (stacked at 375px)`, async () => {
        const page = await open(
          h(FieldRow, null, plainField("a"), fieldWithHint("b")),
          density,
          width,
        );
        try {
          const [labelA, labelB, controlA, controlB] = await Promise.all([
            box(page, labelOf("a")),
            box(page, labelOf("b")),
            box(page, controlOf("a")),
            box(page, controlOf("b")),
          ]);
          if (width >= 640) {
            expect(labelA.top).toBe(labelB.top);
            expect(controlA.top).toBe(controlB.top);
            expect(controlA.left).toBeLessThan(controlB.left);
            // The hint pushed both controls down together: control top is below the hint.
            expect(controlA.top).toBeGreaterThan(labelA.bottom + 16);
          } else {
            // Stacked: one column, no gap beyond the row's 16px between fields.
            expect(controlA.left).toBe(controlB.left);
            expect(labelB.top - (await box(page, slotOf("a"))).bottom).toBe(16);
          }
        } finally {
          await page.close();
        }
      });
    }
  }

  it("a row nobody has a hint in draws exactly as a lone Field (label 20, 6, control)", async () => {
    const page = await open(h(FieldRow, null, plainField("a"), plainField("b")), "staff", 1280);
    try {
      const label = await box(page, labelOf("a"));
      const control = await box(page, slotOf("a"));
      expect(control.top - label.bottom).toBe(0);
      const input = await box(page, controlOf("a"));
      expect(input.top - control.top).toBe(6);
      const lone = await open(h("div", null, plainField("c")), "staff", 1280);
      try {
        const loneLabel = await box(lone, labelOf("c"));
        const loneControl = await box(lone, controlOf("c"));
        expect(loneControl.top - loneLabel.top).toBe(input.top - label.top);
      } finally {
        await lone.close();
      }
    } finally {
      await page.close();
    }
  });

  it("a hint that wraps to two lines moves both controls, still on one line", async () => {
    const long = "A longer hint that needs two lines in a narrow column of the row, so it wraps.";
    const page = await open(
      h(
        "div",
        { style: { width: 360 } },
        h(
          FieldRow,
          { columns: 2, from: "sm" },
          plainField("a"),
          fieldWithHint("b", { description: long }),
        ),
      ),
      "client",
      1280,
    );
    try {
      const [controlA, controlB, hint] = await Promise.all([
        box(page, controlOf("a")),
        box(page, controlOf("b")),
        box(page, "#b-description"),
      ]);
      expect(hint.height).toBeGreaterThan(16);
      expect(controlA.top).toBe(controlB.top);
    } finally {
      await page.close();
    }
  });

  it("an error under one control does not move the neighbour's control, and sits under its own", async () => {
    const page = await open(
      h(FieldRow, null, plainField("a", { error: "Choose a type" }), fieldWithHint("b")),
      "staff",
      1280,
    );
    try {
      const [controlA, controlB, error] = await Promise.all([
        box(page, controlOf("a")),
        box(page, controlOf("b")),
        box(page, "#a-error"),
      ]);
      expect(controlA.top).toBe(controlB.top);
      expect(error.top).toBeGreaterThanOrEqual(controlA.bottom);
      expect(error.left).toBe(controlA.left);
    } finally {
      await page.close();
    }
  });

  it("a hidden label does not leave a gap: its control lines up with its neighbour's", async () => {
    const page = await open(
      h(
        FieldRow,
        null,
        plainField("a"),
        h(Field, { id: "b", label: "Hidden", labelHidden: true }, probe("b")),
      ),
      "staff",
      1280,
    );
    try {
      const [controlA, controlB] = await Promise.all([
        box(page, controlOf("a")),
        box(page, controlOf("b")),
      ]);
      expect(controlA.top).toBe(controlB.top);
    } finally {
      await page.close();
    }
  });

  it("a row of only hidden labels adds no space above its controls", async () => {
    const page = await open(
      h(
        FieldRow,
        null,
        h(Field, { id: "a", label: "A", labelHidden: true }, probe("a")),
        h(Field, { id: "b", label: "B", labelHidden: true }, probe("b")),
      ),
      "staff",
      1280,
    );
    try {
      expect((await box(page, controlOf("a"))).top).toBe(16);
    } finally {
      await page.close();
    }
  });

  for (const columns of [3, 4] as const) {
    it(`${columns} columns: every control shares a top and the fields share the row`, async () => {
      const ids = Array.from({ length: columns }, (_, i) => `f${i}`);
      const page = await open(
        h(
          FieldRow,
          { columns, from: "sm" },
          ...ids.map((id, i) => (i === 1 ? fieldWithHint(id) : plainField(id))),
        ),
        "staff",
        1280,
      );
      try {
        const tops = await Promise.all(ids.map(async (id) => (await box(page, controlOf(id))).top));
        expect(new Set(tops).size).toBe(1);
        const lefts = await Promise.all(
          ids.map(async (id) => (await box(page, controlOf(id))).left),
        );
        expect(new Set(lefts).size).toBe(columns);
      } finally {
        await page.close();
      }
    });
  }

  it("uneven spans: a wide field beside a narrow one, then a second band, each aligned", async () => {
    const page = await open(
      h(
        FieldRow,
        { columns: 3, from: "sm" },
        plainField("a", { className: "sm:col-span-2" }),
        fieldWithHint("b"),
        fieldWithHint("c"),
        plainField("d"),
        plainField("e"),
      ),
      "staff",
      1280,
    );
    try {
      const t = async (id: string) => (await box(page, controlOf(id))).top;
      expect(await t("a")).toBe(await t("b"));
      expect(await t("c")).toBe(await t("d"));
      expect(await t("d")).toBe(await t("e"));
      // The first band has a hint, the second does not (c has one: so it does too); bands differ.
      expect(await t("c")).toBeGreaterThan(await t("a"));
    } finally {
      await page.close();
    }
  });

  it("without subgrid the controls still line up at the foot of their fields", async () => {
    const withoutSubgrid = CSS.replace(
      "@supports (grid-template-rows: subgrid)",
      "@supports (not-a-property: x)",
    );
    const page = await pageWith(browser, {
      css: withoutSubgrid,
      body: `<div data-lax-density="staff" style="padding:16px">${renderToStaticMarkup(
        h(FieldRow, null, plainField("a"), fieldWithHint("b")),
      )}</div>`,
    });
    try {
      const [controlA, controlB] = await Promise.all([
        box(page, controlOf("a")),
        box(page, controlOf("b")),
      ]);
      expect(controlA.bottom).toBe(controlB.bottom);
    } finally {
      await page.close();
    }
  });
});

describe("fields in a row with other content", () => {
  const group = () =>
    h(
      "fieldset",
      { id: "group", className: "flex min-w-0 flex-col gap-1.5", style: { border: 0, padding: 0 } },
      h("legend", { style: { padding: 0 } }, "Identity"),
      h("div", { style: { height: 100 } }, "choices"),
    );

  it("a group beside a Field with a hint is top-aligned and does not push the Field's control down", async () => {
    const page = await open(h(FieldRow, null, fieldWithHint("b"), group()), "staff", 1280);
    try {
      const [label, control, block] = await Promise.all([
        box(page, labelOf("b")),
        box(page, controlOf("b")),
        box(page, "#group"),
      ]);
      expect(block.top).toBe(label.top);
      expect(control.top - label.top).toBeLessThan(60);
    } finally {
      await page.close();
    }
  });

  it("stacked at 375px a group keeps the row gap below it", async () => {
    const page = await open(h(FieldRow, null, group(), plainField("a")), "staff", 375);
    try {
      const [block, next] = await Promise.all([box(page, "#group"), box(page, labelOf("a"))]);
      expect(next.top - block.bottom).toBe(16);
    } finally {
      await page.close();
    }
  });

  it("the space below a row inside space-y is the stack's, not the row's", async () => {
    const page = await open(
      h(
        "div",
        { className: "space-y-3" },
        h(FieldRow, null, plainField("a"), fieldWithHint("b")),
        h("div", { id: "next" }, "next"),
      ),
      "staff",
      1280,
    );
    try {
      const [control, next] = await Promise.all([box(page, slotOf("b")), box(page, "#next")]);
      expect(next.top - control.bottom).toBe(12);
    } finally {
      await page.close();
    }
  });

  it("a margin class on the row is honoured", async () => {
    const page = await open(
      h(
        "div",
        null,
        h(FieldRow, { className: "mb-6" }, plainField("a"), fieldWithHint("b")),
        h("div", { id: "next" }, "next"),
      ),
      "staff",
      1280,
    );
    try {
      const [control, next] = await Promise.all([box(page, slotOf("b")), box(page, "#next")]);
      expect(next.top - control.bottom).toBe(24);
    } finally {
      await page.close();
    }
  });

  it("several children of a control keep the lone Field's 6px between them", async () => {
    const page = await open(
      h(
        FieldRow,
        null,
        h(
          Field,
          { id: "a", label: "Date" },
          h("div", { id: "first", style: { height: 20 } }),
          h("div", { id: "second", style: { height: 20 } }),
        ),
        fieldWithHint("b"),
      ),
      "staff",
      1280,
    );
    try {
      const [first, second] = await Promise.all([box(page, "#first"), box(page, "#second")]);
      expect(second.top - first.bottom).toBe(6);
    } finally {
      await page.close();
    }
  });
});

describe("the error bar follows the Field's error", () => {
  const barOf = (page: Page, id: string) =>
    page.evaluate((fieldId) => {
      const field = document.querySelector(`[id="${fieldId}"]`)?.closest(".lax-field");
      return field ? getComputedStyle(field).borderLeftWidth : null;
    }, id);

  it("shows on a password field, whose control sits several levels down", async () => {
    const page = await open(
      h(Field, { id: "pw", label: "Password", error: "Enter a password" }, h(PasswordInput)),
      "client",
      1280,
    );
    expect(await barOf(page, "pw")).toBe("3px");
    await page.close();
  });

  it("shows on a Field inside a FieldRow, and only on the errored one", async () => {
    const page = await open(
      h(FieldRow, null, plainField("a", { error: "Choose a type" }), fieldWithHint("b")),
      "staff",
      1280,
    );
    expect(await barOf(page, "a")).toBe("3px");
    expect(await barOf(page, "b")).toBe("0px");
    await page.close();
  });

  it("does not show for a token input with a bad token and no Field error", async () => {
    const page = await open(
      h(
        Field,
        { id: "tokens", label: "Emails" },
        h(TokenInput, {
          value: ["nope"],
          onValueChange: () => {},
          validate: () => "Not an email address",
        }),
      ),
      "client",
      1280,
    );
    expect(await barOf(page, "tokens")).toBe("0px");
    await page.close();
  });
});
