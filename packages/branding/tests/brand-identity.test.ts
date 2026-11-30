import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_CTA_ON_DARK,
  BRAND_COLORS,
  BRAND_FIELD_EDGE,
  BRAND_SURFACES,
  PRODUCT_ACCENTS,
  PRODUCT_ACCENTS_ON_DARK,
} from "../src/brand-identity.js";

function channel(value: number): number {
  const scaled = value / 255;
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  );
}

/** WCAG 2.x contrast ratio between two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

/** Account's real page and surface tokens (apps/account/src/app/globals.css). */
const ACCOUNT_LIGHT_SURFACE = "#ffffff";
const ACCOUNT_DARK_PAGE = "#121414";
const ACCOUNT_DARK_SURFACE = "#1a1c1c";

describe("PRODUCT_ACCENTS", () => {
  it("gives LAX Bid the midnight accent", () => {
    expect(PRODUCT_ACCENTS.bid).toBe(BRAND_COLORS.midnight);
  });

  it("gives LAX Account deep teal on light and bright teal on dark", () => {
    expect(PRODUCT_ACCENTS.account).toBe("#0f766e");
    expect(PRODUCT_ACCENTS_ON_DARK.account).toBe("#2dd4bf");
  });

  it("never shares an accent between products, on light or dark", () => {
    const chosen = [
      ...Object.values(PRODUCT_ACCENTS),
      ...Object.values(PRODUCT_ACCENTS_ON_DARK),
    ].filter((accent) => accent !== null);
    expect(new Set(chosen.map((accent) => accent.toLowerCase())).size).toBe(chosen.length);
  });

  it("keeps product accents out of the shared palette", () => {
    const shared = [BRAND_COLORS.obsidian, BRAND_COLORS.lightGray, BRAND_COLORS.lightCream];
    for (const accent of [
      ...Object.values(PRODUCT_ACCENTS),
      ...Object.values(PRODUCT_ACCENTS_ON_DARK),
    ]) {
      if (accent !== null) expect(shared).not.toContain(accent);
    }
  });

  it("only defines a dark accent for products that have a light one", () => {
    for (const product of Object.keys(
      PRODUCT_ACCENTS_ON_DARK,
    ) as (keyof typeof PRODUCT_ACCENTS)[]) {
      if (PRODUCT_ACCENTS_ON_DARK[product] !== null) {
        expect(PRODUCT_ACCENTS[product]).not.toBeNull();
      }
    }
  });

  it("keeps Account's teal at WCAG AA contrast on its real surfaces", () => {
    const light = PRODUCT_ACCENTS.account ?? "";
    const dark = PRODUCT_ACCENTS_ON_DARK.account ?? "";
    expect(contrast(light, ACCOUNT_LIGHT_SURFACE)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, ACCOUNT_DARK_PAGE)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, ACCOUNT_DARK_SURFACE)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps Bid's name readable as text on Account's light and dark surfaces", () => {
    expect(contrast(PRODUCT_ACCENTS.bid ?? "", ACCOUNT_LIGHT_SURFACE)).toBeGreaterThanOrEqual(4.5);
    const dark = PRODUCT_ACCENTS_ON_DARK.bid ?? "";
    expect(contrast(dark, ACCOUNT_DARK_PAGE)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, ACCOUNT_DARK_SURFACE)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps a readable label on Account's teal primary button in both themes", () => {
    expect(contrast("#ffffff", PRODUCT_ACCENTS.account ?? "")).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(BRAND_COLORS.obsidian, PRODUCT_ACCENTS_ON_DARK.account ?? ""),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps navy and teal exclusive to their own product", () => {
    const entries = Object.entries(PRODUCT_ACCENTS);
    for (const [product, accent] of entries) {
      if (accent === BRAND_COLORS.midnight) expect(product).toBe("bid");
      if (accent === "#0f766e") expect(product).toBe("account");
    }
  });
});

describe("product accent primitives", () => {
  const primitives = readFileSync(
    fileURLToPath(new URL("../public/brand-primitives.css", import.meta.url)),
    "utf8",
  );
  const declared = (name: string) =>
    primitives.match(new RegExp(`^\\s*${name}:\\s*([^;]+);`, "m"))?.[1]?.trim();

  it.each(["bid", "shop", "account"] as const)(
    "declares %s's accent once, light and dark",
    (product) => {
      expect(declared(`--brand-accent-${product}`)).toBe(PRODUCT_ACCENTS[product]);
      expect(declared(`--brand-accent-${product}-on-dark`)).toBe(PRODUCT_ACCENTS_ON_DARK[product]);
    },
  );

  it("gives lax.art no accent primitive", () => {
    expect(PRODUCT_ACCENTS.art).toBeNull();
    expect(primitives).not.toMatch(/--brand-accent-art/);
  });

  it("declares Account's dark primary button", () => {
    expect(declared("--brand-accent-account-cta-on-dark")).toBe(ACCOUNT_CTA_ON_DARK);
  });

  it("keeps the earlier navy names as aliases of Bid's accent", () => {
    expect(declared("--brand-midnight")).toBe("var(--brand-accent-bid)");
    expect(declared("--brand-midnight-on-dark")).toBe("var(--brand-accent-bid-on-dark)");
  });

  it("declares each accent literal only once", () => {
    const literals = [
      ...Object.values(PRODUCT_ACCENTS),
      ...Object.values(PRODUCT_ACCENTS_ON_DARK),
      ACCOUNT_CTA_ON_DARK,
    ].filter((accent) => accent !== null);
    for (const accent of literals) {
      expect(primitives.split(accent).length - 1, accent).toBe(1);
    }
  });

  it("keeps obsidian text on Account's dark primary button at AA, and the button off the page", () => {
    expect(contrast(BRAND_COLORS.obsidian, ACCOUNT_CTA_ON_DARK)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ACCOUNT_CTA_ON_DARK, ACCOUNT_DARK_PAGE)).toBeGreaterThanOrEqual(3);
  });
});

describe("BRAND_SURFACES", () => {
  const primitives = readFileSync(
    fileURLToPath(new URL("../public/brand-primitives.css", import.meta.url)),
    "utf8",
  );

  it("mirrors the light paper in the CSS primitives", () => {
    expect(primitives).toContain(`--brand-paper: ${BRAND_SURFACES.paper};`);
  });

  it("mirrors the dark-mode paper in the CSS primitives", () => {
    expect(primitives).toContain(`--brand-paper-on-dark: ${BRAND_SURFACES.paperOnDark};`);
  });

  it("keeps ink text readable on paper and cream text readable on dark paper", () => {
    expect(contrast(BRAND_COLORS.obsidian, BRAND_SURFACES.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(BRAND_COLORS.lightCream, BRAND_SURFACES.paperOnDark)).toBeGreaterThanOrEqual(
      4.5,
    );
    // Body and secondary text in both products: #474747 on light paper, #c9c5bc on dark paper.
    expect(contrast("#474747", BRAND_SURFACES.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#c9c5bc", BRAND_SURFACES.paperOnDark)).toBeGreaterThanOrEqual(4.5);
  });

  it("mirrors the dark mat edge in the CSS primitives", () => {
    expect(primitives).toContain(
      `--brand-work-mat-edge-on-dark: ${BRAND_SURFACES.workMatEdgeOnDark};`,
    );
  });

  it("draws the dark mat edge visibly lighter than the dark paper and the dark page", () => {
    expect(contrast(BRAND_SURFACES.workMatEdgeOnDark, BRAND_SURFACES.paperOnDark)).toBeGreaterThan(
      1.3,
    );
    expect(contrast(BRAND_SURFACES.workMatEdgeOnDark, "#121414")).toBeGreaterThan(1.3);
  });
});

describe("BRAND_FIELD_EDGE", () => {
  const primitives = readFileSync(
    fileURLToPath(new URL("../public/brand-primitives.css", import.meta.url)),
    "utf8",
  );

  it("mirrors both edges in the CSS primitives", () => {
    expect(primitives).toContain(`--brand-field-edge: ${BRAND_FIELD_EDGE.light};`);
    expect(primitives).toContain(`--brand-field-edge-on-dark: ${BRAND_FIELD_EDGE.onDark};`);
  });

  // Page, surface, paper and container tints of Bid, Shop, lax.art, LAX Account and LAX Admin.
  const LIGHT_SURFACES = ["#ffffff", "#f3f3f3", "#eeeeee", "#e8e8e8", "#f6f5f2"] as const;
  const DARK_SURFACES = [
    "#121414",
    "#1a1c1c",
    "#0f1111",
    "#2d2f2e",
    "#333534",
    "#181a1a",
    "#111313",
  ] as const;

  it.each([...LIGHT_SURFACES, BRAND_SURFACES.paper])("clears 3:1 on light %s", (surface) => {
    expect(contrast(BRAND_FIELD_EDGE.light, surface)).toBeGreaterThanOrEqual(3);
  });

  it.each([...DARK_SURFACES, BRAND_SURFACES.paperOnDark])("clears 3:1 on dark %s", (surface) => {
    expect(contrast(BRAND_FIELD_EDGE.onDark, surface)).toBeGreaterThanOrEqual(3);
  });
});
