import { describe, expect, it } from "vitest";
import { LAX_AUCTIONS_FIXTURE_SUBJECTS, buildLaxAuctionsFixture } from "./lax-auctions-fixture.js";

const { joinedAndSignedIn, existingSignedIn, joinedNotFinished } = LAX_AUCTIONS_FIXTURE_SUBJECTS;
const createdAt = {
  [joinedAndSignedIn]: new Date("2026-03-04T10:00:00Z"),
  [existingSignedIn]: new Date("2025-11-20T09:00:00Z"),
  [joinedNotFinished]: new Date("2026-06-01T16:30:00Z"),
};
// Thu 24 Dec 2026, 05:36 UTC: the week began Mon 21 Dec, the month on 1 Dec.
const NOW = new Date("2026-12-24T05:36:00Z");
const WEEK_START = new Date("2026-12-21T00:00:00Z");

describe("LAX Auctions seed fixture", () => {
  const rows = buildLaxAuctionsFixture(NOW, createdAt);

  it("has the three cases the design names, for three different people", () => {
    const [joined, existing, unfinished] = rows;
    expect(joined?.joinedAt && joined.firstSignedInAt).toBeTruthy();
    expect(existing?.joinedAt).toBeNull();
    expect(existing?.firstSignedInAt).toBeTruthy();
    expect(unfinished?.joinedAt).toBeTruthy();
    expect(unfinished?.firstSignedInAt).toBeNull();
    expect(new Set(rows.map((row) => row.subjectId)).size).toBe(3);
  });

  it("takes joinedAt from the person's own account creation date", () => {
    expect(rows[0]?.joinedAt).toEqual(createdAt[joinedAndSignedIn]);
    expect(rows[2]?.joinedAt).toEqual(createdAt[joinedNotFinished]);
  });

  it("satisfies the table's checks", () => {
    for (const row of rows) {
      expect(row.joinedAt != null || row.firstSignedInAt != null).toBe(true);
      expect(row.firstSignedInAt == null).toBe(row.lastSignedInAt == null);
      if (row.firstSignedInAt && row.lastSignedInAt) {
        expect(row.lastSignedInAt.getTime()).toBeGreaterThanOrEqual(row.firstSignedInAt.getTime());
      }
    }
  });

  it("dates sign-ins inside the current week and month, never in the future", () => {
    for (const row of rows) {
      for (const at of [row.firstSignedInAt, row.lastSignedInAt]) {
        if (!at) continue;
        expect(at.getTime()).toBeGreaterThanOrEqual(WEEK_START.getTime());
        expect(at.getTime()).toBeLessThanOrEqual(NOW.getTime());
      }
    }
  });

  it("stays inside the week and before now when the seed runs early on a Monday", () => {
    const monday = new Date("2026-12-21T00:20:00Z");
    for (const row of buildLaxAuctionsFixture(monday, createdAt)) {
      for (const at of [row.firstSignedInAt, row.lastSignedInAt]) {
        if (!at) continue;
        expect(at.getTime()).toBeGreaterThanOrEqual(WEEK_START.getTime());
        expect(at.getTime()).toBeLessThanOrEqual(monday.getTime());
      }
    }
  });
});
