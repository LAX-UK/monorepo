import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import {
  loadBidDesignSystem,
  loadDesignSystem,
  paletteRaised,
  retiredColourNames,
  tokenApps,
  unresolvedColourUtilities,
} from "./check-colour-utilities.mjs";

describe("unresolvedColourUtilities", () => {
  let designSystem;
  before(async () => {
    designSystem = await loadBidDesignSystem();
  });

  it("finds colour utilities with no token behind them", () => {
    assert.deepEqual(
      unresolvedColourUtilities(designSystem, [
        "bg-lax-surface-2",
        "text-staff-success",
        "text-brand-600",
        "border-not-a-colour/30",
      ]),
      ["bg-lax-surface-2", "text-staff-success", "text-brand-600", "border-not-a-colour/30"],
    );
  });

  it("passes defined colours, opacity, arbitrary values and non-colour forms of the same roots", () => {
    assert.deepEqual(
      unresolvedColourUtilities(designSystem, [
        "bg-lax-sunken",
        "text-staff-success-fg",
        "bg-lax-warning-bg",
        "border-lax-warning-dot/35",
        "text-[var(--lax-success-fg)]",
        "text-sm",
        "text-left",
        "border-2",
        "border-t",
        "bg-cover",
        "shadow-none",
        "ring-2",
        "hover:bg-lax-sunken",
      ]),
      [],
    );
  });

  it("ignores words that only look like utilities", () => {
    assert.deepEqual(
      unresolvedColourUtilities(designSystem, ["to-pay", "to-do", "text-entry"]),
      [],
    );
  });
});

describe("every app's own stylesheet", () => {
  it("covers each app that has a globals.css", () => {
    assert.deepEqual(tokenApps(), ["account", "shop-admin", "web"]);
  });

  it("flags a missing token against another app's design system", async () => {
    const designSystem = await loadDesignSystem("shop-admin");
    assert.deepEqual(unresolvedColourUtilities(designSystem, ["bg-not-a-token", "bg-lax-sunken"]), [
      "bg-not-a-token",
    ]);
  });

  it("does not read tab ids such as from-zoho-new as colours", async () => {
    const designSystem = await loadDesignSystem("shop-admin");
    assert.deepEqual(unresolvedColourUtilities(designSystem, ["from-zoho-new", "to-print"]), []);
  });
});

describe("paletteRaised (--no-palette)", () => {
  const baseline = { "apps/web/src/a.tsx": { brandScale: 2, paletteColour: 1 } };

  it("fails on a new file, a higher count and each palette finding", () => {
    assert.deepEqual(
      paletteRaised(
        {
          "apps/web/src/a.tsx": { brandScale: 3, paletteColour: 1 },
          "apps/art/src/b.tsx": { whiteBlack: 1, pxText: 4 },
        },
        baseline,
      ),
      ["apps/art/src/b.tsx: whiteBlack 0 -> 1", "apps/web/src/a.tsx: brandScale 2 -> 3"],
    );
  });

  it("passes on equal or lower counts and on findings that are not palette ones", () => {
    assert.deepEqual(
      paletteRaised(
        { "apps/web/src/a.tsx": { brandScale: 1 }, "apps/web/src/c.tsx": { pxText: 2 } },
        baseline,
      ),
      [],
    );
  });
});

describe("retiredColourNames", () => {
  it("finds the retired tokens, utilities and tone names once each", () => {
    assert.deepEqual(
      retiredColourNames(
        'color: var(--color-lot-orange); class="bg-accent-gold/10 text-accent-gold" tone: "accent-blue"',
      ),
      ["lot-orange", "accent-gold", "accent-blue"],
    );
  });

  it("leaves the product accent, the live accent and longer words alone", () => {
    assert.deepEqual(
      retiredColourNames("--color-product-accent --brand-accent-bid-on-dark accent-live golden"),
      [],
    );
  });
});
