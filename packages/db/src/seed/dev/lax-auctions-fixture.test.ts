import { describe, expect, it } from "vitest";
import { DEMO_SEED_NOW } from "./demo-seed-clock.js";
import { LAX_AUCTIONS_FIXTURE, LAX_AUCTIONS_FIXTURE_SUBJECTS } from "./lax-auctions-fixture.js";

describe("LAX Auctions seed fixture", () => {
  it("has the three cases the design names, for three different people", () => {
    const [joined, existing, unfinished] = LAX_AUCTIONS_FIXTURE;
    expect(joined?.joinedAt && joined.firstSignedInAt).toBeTruthy();
    expect(existing?.joinedAt).toBeNull();
    expect(existing?.firstSignedInAt).toBeTruthy();
    expect(unfinished?.joinedAt).toBeTruthy();
    expect(unfinished?.firstSignedInAt).toBeNull();
    expect(new Set(LAX_AUCTIONS_FIXTURE.map((row) => row.subjectId)).size).toBe(3);
    expect(Object.values(LAX_AUCTIONS_FIXTURE_SUBJECTS)).toHaveLength(3);
  });

  it("satisfies the table's checks", () => {
    for (const row of LAX_AUCTIONS_FIXTURE) {
      expect(row.joinedAt != null || row.firstSignedInAt != null).toBe(true);
      expect(row.firstSignedInAt == null).toBe(row.lastSignedInAt == null);
      if (row.firstSignedInAt && row.lastSignedInAt) {
        expect(row.lastSignedInAt.getTime()).toBeGreaterThanOrEqual(row.firstSignedInAt.getTime());
      }
    }
  });

  it("is dated before the demo clock", () => {
    for (const row of LAX_AUCTIONS_FIXTURE) {
      for (const at of [row.joinedAt, row.firstSignedInAt, row.lastSignedInAt]) {
        if (at) expect(at.getTime()).toBeLessThan(DEMO_SEED_NOW.getTime());
      }
    }
  });
});
