import { describe, expect, it } from "vitest";
import { watchlistWithLotRowSchema } from "./dashboard.schema";

const row = { watchlistId: "w1", lotId: "l1", createdAt: "2027-01-01T00:00:00Z", lot: null };
const parse = (atgSale: unknown) => watchlistWithLotRowSchema.parse({ ...row, atgSale }).atgSale;

describe("a watched lot's partner sale facts", () => {
  it("reads a listed sale, with its times as dates", () => {
    const sale = parse({
      listing: "listed",
      status: "draft",
      sellingPlatform: "atg",
      atgAuctionState: "live",
      startTime: "2027-01-10T18:00:00Z",
      endTime: "2027-01-19T19:00:00Z",
    });
    expect(sale).toMatchObject({ listing: "listed", endTime: new Date("2027-01-19T19:00:00Z") });
  });

  it("keeps a sale that is no longer shown", () => {
    expect(parse({ listing: "no_longer_shown" })).toEqual({ listing: "no_longer_shown" });
  });

  it("says a payload it cannot read is unreadable, rather than dropping it", () => {
    expect(parse({ listing: "listed" })).toEqual({ listing: "unreadable" });
  });

  it("leaves LAX rows without the field", () => {
    expect(watchlistWithLotRowSchema.parse(row)).not.toHaveProperty("atgSale");
  });
});
