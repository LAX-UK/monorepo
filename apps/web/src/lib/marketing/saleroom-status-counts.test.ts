import { countSaleroomStatuses } from "@/lib/marketing/saleroom-status-counts";
import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";

function lot(id: string, status: string, title = `Lot ${id}`): Lot {
  return { id, status, title } as unknown as Lot;
}

const lots = [
  lot("1", "active", "Blue vase"),
  lot("2", "scheduled", "Blue print"),
  lot("3", "scheduled", "Red chair"),
  lot("4", "ended", "Blue chair"),
  lot("4", "ended", "Blue chair"),
];

describe("countSaleroomStatuses", () => {
  it("counts each status once per lot", () => {
    expect(countSaleroomStatuses(lots, { catalogSearch: "", holdsWholeCatalogue: true })).toEqual({
      all: 4,
      live: 1,
      upcoming: 2,
      ended: 1,
      withdrawn: 0,
    });
  });

  it("keeps the search but not the status, so each option shows what it would give", () => {
    expect(
      countSaleroomStatuses(lots, { catalogSearch: "blue", holdsWholeCatalogue: true }),
    ).toEqual({ all: 3, live: 1, upcoming: 1, ended: 1, withdrawn: 0 });
  });

  it("counts withdrawn lots on their own and in All, with the search applied", () => {
    const withdrawn = [
      { id: "w1", lotNumber: 5, title: "Blue bowl" },
      { id: "w2", lotNumber: 6, title: "Green bowl" },
    ];
    expect(
      countSaleroomStatuses(lots, { catalogSearch: "", holdsWholeCatalogue: true, withdrawn }),
    ).toEqual({ all: 6, live: 1, upcoming: 2, ended: 1, withdrawn: 2 });
    expect(
      countSaleroomStatuses(lots, { catalogSearch: "blue", holdsWholeCatalogue: true, withdrawn }),
    ).toEqual({ all: 4, live: 1, upcoming: 1, ended: 1, withdrawn: 1 });
  });

  it("gives no counts when the page holds only part of the sale", () => {
    expect(
      countSaleroomStatuses(lots, { catalogSearch: "", holdsWholeCatalogue: false }),
    ).toBeNull();
  });
});
