import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { loadBidDesignSystem, unresolvedColourUtilities } from "./check-colour-utilities.mjs";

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
