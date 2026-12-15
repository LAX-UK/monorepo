import { formatGbpPence } from "@auction/shop-portal/vm";
import { describe, expect, it } from "vitest";

/** The merchandise list used a local `Intl` formatter; the shared one must print the same text. */
describe("merchandise price", () => {
  it.each([0, 5, 95, 1000, 4950, 12_345, 1_234_567])("prints %i pence as before", (pence) => {
    const before = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(
      pence / 100,
    );
    expect(formatGbpPence(pence)).toBe(before);
  });
});
