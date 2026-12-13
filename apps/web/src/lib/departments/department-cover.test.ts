import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { departmentCover, latestSoldCoverLot } from "./department-cover";

function lot(overrides: Partial<Lot>): Lot {
  return {
    id: "l1",
    title: "Blue Study",
    lotNumber: 12,
    images: ["lots/blue.jpg"],
    status: "ended",
    hasWinner: true,
    checkoutPricing: { totalMajor: "1200.00" },
    ...overrides,
  } as Lot;
}

describe("latestSoldCoverLot", () => {
  it("takes the first sold lot with a picture and a lot number", () => {
    const lots = [
      lot({ id: "unsold", hasWinner: false }),
      lot({ id: "bare", images: [] }),
      lot({ id: "unnumbered", lotNumber: null }),
      lot({ id: "ok" }),
    ];
    expect(latestSoldCoverLot(lots)?.id).toBe("ok");
  });

  it("is null when nothing qualifies", () => {
    expect(latestSoldCoverLot([lot({ status: "active" })])).toBeNull();
  });
});

describe("departmentCover", () => {
  it("shows the department's picture first, as a photo for a wall department", () => {
    const cover = departmentCover({
      slug: "paintings",
      heroImageKey: "d/p.jpg",
      soldLots: [lot({})],
    });
    expect(cover).toMatchObject({ look: "photo", image: { key: "d/p.jpg" } });
  });

  it("shows the department's picture as an object for a motor car department", () => {
    const cover = departmentCover({ slug: "motor-cars", heroImageKey: "d/m.jpg", soldLots: [] });
    expect(cover).toMatchObject({ look: "object" });
  });

  it("falls back to the latest sold lot, credited, as an object", () => {
    const cover = departmentCover({ slug: "paintings", heroImageKey: null, soldLots: [lot({})] });
    expect(cover).toMatchObject({ look: "object", image: { key: "lots/blue.jpg" } });
    expect(cover.look === "plain" ? null : cover.credit?.text).toContain("Lot 12 · Blue Study");
  });

  it("is plain when there is no picture at all", () => {
    expect(departmentCover({ slug: "paintings", heroImageKey: null, soldLots: [] })).toEqual({
      look: "plain",
    });
  });

  it("is plain, and logs, when the cover cannot be built", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = {
      get length(): number {
        throw new Error("boom");
      },
    } as unknown as Lot[];
    expect(departmentCover({ slug: "paintings", heroImageKey: null, soldLots: broken })).toEqual({
      look: "plain",
    });
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("departmentCover"),
      expect.any(Error),
    );
    error.mockRestore();
  });

  it("credits the price the way /sell does: premium-inclusive total in the platform currency", () => {
    const cover = departmentCover({ slug: "paintings", heroImageKey: null, soldLots: [lot({})] });
    expect(cover.look === "plain" ? null : cover.credit?.text).toContain("£1,200");
  });
});
