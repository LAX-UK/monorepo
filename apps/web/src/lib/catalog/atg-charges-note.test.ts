import { describe, expect, it } from "vitest";
import { atgChargesNote } from "./atg-charges-note";

const flat = (rate: string) => ({ atgBuyerPremiumRate: rate });

describe("atgChargesNote", () => {
  it("says what a winner pays on top of the hammer, with the total", () => {
    expect(atgChargesNote(flat("0.10"), "live")).toEqual({
      text: "Charges: 10% buyer's premium + VAT, and a 3% internet surcharge + VAT, on the hammer price. 15.6% in total.",
      termsHref: "/terms#charges",
      termsLabel: "See full terms",
    });
  });

  it("follows the sale's own rate", () => {
    expect(atgChargesNote(flat("0.25"), "before")?.text).toContain("25% buyer's premium");
    expect(atgChargesNote(flat("0.25"), "before")?.text).toContain("33.6% in total.");
  });

  it.each(["before", "live", "closing", "finished"] as const)("shows in the %s phase", (phase) => {
    expect(atgChargesNote(flat("0.10"), phase)).not.toBeNull();
  });

  it("is hidden once the sale has ended", () => {
    expect(atgChargesNote(flat("0.10"), "ended")).toBeNull();
  });

  it("shows for a lot still open or awaiting its result, not for one with a result", () => {
    expect(atgChargesNote(flat("0.10"), "live", { kind: "open" })).not.toBeNull();
    expect(atgChargesNote(flat("0.10"), "finished", { kind: "closed" })).not.toBeNull();
    expect(
      atgChargesNote(flat("0.10"), "ended", { kind: "sold", hammerPrice: "9200.00" }),
    ).toBeNull();
    expect(atgChargesNote(flat("0.10"), "live", { kind: "not_sold" })).toBeNull();
  });

  it("still shows the surcharge when the sale charges no premium", () => {
    expect(atgChargesNote(flat("0"), "live")?.text).toBe(
      "Charges: a 3% internet surcharge + VAT, on the hammer price. 3.6% in total.",
    );
  });

  it("is hidden when the API sent no usable rate", () => {
    expect(atgChargesNote({}, "live")).toBeNull();
    expect(atgChargesNote({ atgBuyerPremiumRate: "n/a" }, "live")).toBeNull();
  });
});
