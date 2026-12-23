import type { AtgLotOutcome } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  type LotStaffRead,
  type StaffLotState,
  atgLotStaffState,
  staffLotStateOf,
} from "./lot-staff-state.js";
import { STAFF_SALE_BUCKETS, type StaffSaleBucket } from "./sale-staff-state.js";

const NOW = new Date("2026-12-13T18:00:00Z");
const HOUR = 3_600_000;
const iso = (offsetHours: number) => new Date(NOW.getTime() + offsetHours * HOUR).toISOString();

describe("atgLotStaffState", () => {
  const table: Array<[StaffSaleBucket, AtgLotOutcome, StaffLotState | null]> = [
    ["upcoming", "open", { phase: "upcoming", status: "scheduled" }],
    ["live", "open", { phase: "live", status: "active" }],
    // A result is final only once the auction is closed: until then an ended lot reads Closed.
    ["live", "sold", { phase: "closed", status: "ended" }],
    ["live", "not_sold", { phase: "closed", status: "ended" }],
    ["ended", "sold", { phase: "sold", status: "ended" }],
    ["ended", "not_sold", { phase: "not_sold", status: "ended" }],
    // A lot still open when the auction closed has no result.
    ["ended", "open", { phase: "closed", status: "ended" }],
    // A sale ATG does not own, or that never ran, gives its lots no ATG state.
    ["draft", "open", null],
    ["cancelled", "open", null],
  ];

  it.each(table)("a lot of a %s sale that ATG reports as %s", (bucket, outcome, expected) => {
    expect(atgLotStaffState(bucket, outcome)).toEqual(expected);
  });

  it("covers every sale bucket", () => {
    const covered = new Set(table.map(([bucket]) => bucket));
    expect([...covered].sort()).toEqual([...STAFF_SALE_BUCKETS].sort());
  });
});

describe("staffLotStateOf", () => {
  const owned = (over: Partial<LotStaffRead["sale"]> = {}): LotStaffRead["sale"] =>
    ({
      status: "draft",
      startTime: iso(-1),
      endTime: iso(1),
      sellingPlatform: "atg",
      atgRemoteStatus: "published",
      atgLinked: true,
      atgLotCount: 4,
      atgEndedLotCount: 0,
      atgSoldLotCount: 0,
      atgSyncEnabled: true,
      ...over,
    }) as LotStaffRead["sale"];

  it("reads a lot of a published sale that has started as live", () => {
    expect(staffLotStateOf({ sale: owned(), outcome: "open" }, NOW)?.phase).toBe("live");
  });

  it("reads the same lot as upcoming before its sale starts", () => {
    const sale = owned({ startTime: iso(1) });
    expect(staffLotStateOf({ sale, outcome: "open" }, NOW)?.phase).toBe("upcoming");
  });

  it("reads a sold lot of a closed auction as sold", () => {
    const sale = owned({ atgRemoteStatus: "closed", atgClosedAt: iso(-1) });
    expect(staffLotStateOf({ sale, outcome: "sold" }, NOW)?.phase).toBe("sold");
  });

  it("keeps the bucket when the last check is stale", () => {
    const sale = owned({ atgLastPolledAt: iso(-5) });
    expect(staffLotStateOf({ sale, outcome: "open" }, NOW)?.phase).toBe("live");
  });
});
