import { applyLotsLensBadges } from "@/lib/admin/apply-lots-lens-badges";
import { lotLensItems } from "@/lib/admin/catalog/lots-lenses";
import { describe, expect, it } from "vitest";

const counts = {
  all: 10,
  draft: 2,
  upcoming: 0,
  live: 5,
  ended: 3,
  withdrawn: 0,
  ending: 1,
  attention: 1,
};

describe("applyLotsLensBadges", () => {
  it("gives every tab its count, zero included, as Sales does", () => {
    const badges = Object.fromEntries(
      applyLotsLensBadges(lotLensItems({}), counts).map((lens) => [lens.id, lens.badge]),
    );
    expect(badges).toEqual({
      all: 10,
      draft: 2,
      upcoming: 0,
      live: 5,
      ended: 3,
      withdrawn: 0,
    });
  });

  it("gives no tab a count when the summary could not be read", () => {
    for (const lens of applyLotsLensBadges(lotLensItems({}), null)) {
      expect(lens).not.toHaveProperty("badge");
    }
  });

  it("leaves the withdrawal requests tab to its own count", () => {
    const tabs = applyLotsLensBadges(lotLensItems({}, 3), counts);
    expect(tabs.at(-1)).not.toHaveProperty("badge");
  });
});
