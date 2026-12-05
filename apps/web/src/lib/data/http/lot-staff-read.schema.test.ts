import { describe, expect, it, vi } from "vitest";
import { parseLotStaffRead } from "./lot-staff-read.schema";

const sale = {
  status: "draft",
  startTime: "2026-12-01T18:00:00.000Z",
  endTime: "2026-12-20T18:00:00.000Z",
  atgSyncEnabled: true,
  sellingPlatform: "atg",
  atgRemoteStatus: "published",
  atgLotCount: 265,
};

describe("parseLotStaffRead", () => {
  it("reads the sale facts and the lot's outcome", () => {
    const read = parseLotStaffRead(
      { sale, outcome: "sold", hammerPrice: "9200.00", numberOfBids: 4 },
      "lot_1",
    );
    expect(read?.outcome).toBe("sold");
    expect(read).toMatchObject({ hammerPrice: "9200.00", numberOfBids: 4 });
    expect(read?.sale).toMatchObject({ sellingPlatform: "atg", atgRemoteStatus: "published" });
  });

  it("has nothing for a lot the API sent no facts for", () => {
    expect(parseLotStaffRead(undefined)).toBeUndefined();
    expect(parseLotStaffRead(null)).toBeUndefined();
  });

  it("has nothing when the bid count is missing, rather than reading it as none", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(
      parseLotStaffRead({ sale, outcome: "open", hammerPrice: null }, "lot_1"),
    ).toBeUndefined();
    warn.mockRestore();
  });

  it("has nothing, and says so, when the outcome or the sale cannot be read", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(parseLotStaffRead({ sale, outcome: "later", numberOfBids: 0 }, "lot_1")).toBeUndefined();
    expect(
      parseLotStaffRead(
        { sale: { status: "nonsense" }, outcome: "open", numberOfBids: 0 },
        "lot_1",
      ),
    ).toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
