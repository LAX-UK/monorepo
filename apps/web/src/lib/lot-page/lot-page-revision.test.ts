import { describe, expect, it } from "vitest";
import { lotPageRevision } from "./use-lot-page-view";

const base = { currentPrice: "150.00", lifecycleKind: "live", entryCount: 3, historyEpoch: 0 };

describe("lotPageRevision", () => {
  it("moves with a price, a state and a bid", () => {
    const revision = lotPageRevision(base);
    expect(lotPageRevision({ ...base, currentPrice: "160.00" })).not.toBe(revision);
    expect(lotPageRevision({ ...base, lifecycleKind: "endedSold" })).not.toBe(revision);
    expect(lotPageRevision({ ...base, entryCount: 4 })).not.toBe(revision);
  });

  it("moves when the server says the history reads differently, so the first row stops saying Bidder", () => {
    expect(lotPageRevision({ ...base, historyEpoch: 1 })).not.toBe(lotPageRevision(base));
  });

  it("stays put when nothing changed", () => {
    expect(lotPageRevision(base)).toBe(lotPageRevision({ ...base }));
  });
});
