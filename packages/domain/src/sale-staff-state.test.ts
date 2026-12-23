import { describe, expect, it } from "vitest";
import { atgSalePhaseOf } from "./atg-sale-phase.js";
import {
  ATG_FRESH_MAX_AGE_MS,
  ATG_POLL_AFTER_CLOSE_MS,
  ATG_STALE_AFTER_MS,
  type AtgOwnedStaffStateFacts,
  type OtherStaffStateFacts,
  STAFF_SALE_BUCKETS,
  type SaleSetupFacts,
  type SaleStaffStateFacts,
  saleNeedsSetup,
  saleStaffState,
  staffSaleBucketOfStatus,
} from "./sale-staff-state.js";

const NOW = new Date("2026-12-13T18:00:00Z");
const MIN = 60_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const ahead = (ms: number) => new Date(NOW.getTime() + ms);

/** An ATG-owned, published sale, open for bidding, checked a minute ago. */
function owned(over: Partial<AtgOwnedStaffStateFacts> = {}): AtgOwnedStaffStateFacts {
  return {
    status: "draft",
    startTime: ago(60 * MIN),
    endTime: ahead(60 * MIN),
    sellingPlatform: "atg",
    atgLinked: true,
    atgRemoteStatus: "published",
    atgLotCount: 265,
    atgEndedLotCount: 0,
    atgSoldLotCount: 0,
    atgBiddingClosed: false,
    atgPublishedAt: ago(120 * MIN),
    atgLastPolledAt: ago(MIN),
    atgSyncEnabled: true,
    ...over,
  };
}

function lax(over: Partial<OtherStaffStateFacts> = {}): OtherStaffStateFacts {
  return {
    status: "draft",
    startTime: ahead(24 * 60 * MIN),
    endTime: ahead(48 * 60 * MIN),
    sellingPlatform: "free",
    atgSyncEnabled: true,
    ...over,
  };
}

describe("atgSalePhaseOf", () => {
  const base = { startTime: ago(MIN), endTime: ahead(MIN), ended: false };

  it.each([
    ["before the start", { ...base, startTime: ahead(MIN) }, "before"],
    ["at the start", { ...base, startTime: NOW }, "live"],
    ["open", base, "live"],
    ["at the end time", { ...base, endTime: NOW }, "closing"],
    ["past the end time", { ...base, endTime: ago(MIN) }, "closing"],
    ["every lot ended", { ...base, biddingClosed: true }, "finished"],
    ["closed by staff", { ...base, ended: true, biddingClosed: true }, "ended"],
    ["closed before its start", { ...base, startTime: ahead(MIN), ended: true }, "ended"],
  ] as const)("%s reads %s", (_name, facts, phase) => {
    expect(atgSalePhaseOf(facts, NOW)).toBe(phase);
  });

  it("accepts ISO strings", () => {
    expect(
      atgSalePhaseOf(
        { startTime: ago(MIN).toISOString(), endTime: ahead(MIN).toISOString(), ended: false },
        NOW,
      ),
    ).toBe("live");
  });
});

describe("saleStaffState: sales LAX runs", () => {
  it.each([
    ["draft", "draft", "draft"],
    ["scheduled", "upcoming", "upcoming"],
    ["active", "live", "live"],
    ["ended", "ended", "ended"],
    ["cancelled", "cancelled", "cancelled"],
  ] as const)("%s reads %s in the %s bucket", (status, phase, bucket) => {
    expect(saleStaffState(lax({ status }), NOW)).toEqual({ runsOn: "lax", phase, bucket });
  });

  it("keeps a live sale live while its room is paused", () => {
    const state = saleStaffState(lax({ status: "active", roomPaused: true }), NOW);
    expect(state.phase).toBe("live");
    expect(state.bucket).toBe("live");
  });

  it("ignores ATG freshness and overlays for a LAX sale", () => {
    const state = saleStaffState(
      lax({ status: "active", atgLastPolledAt: ago(5 * 60 * MIN), atgRemotePublished: false }),
      NOW,
    );
    expect(state.overlay).toBeUndefined();
    expect(state.freshness).toBeUndefined();
  });
});

describe("saleStaffState: draft linked to ATG, not owned", () => {
  const linked = (over: Partial<OtherStaffStateFacts>) => lax({ atgLinked: true, ...over });

  it.each([
    ["pending", { atgRemoteStatus: "pending" as const }, "not_sent"],
    [
      "pending with an error",
      { atgRemoteStatus: "pending" as const, atgHasSyncError: true },
      "send_failed",
    ],
    ["created, not approved", { atgRemoteStatus: "created" as const }, "awaiting_approval"],
    [
      "created with atg_approved_at",
      { atgRemoteStatus: "created" as const, atgApprovedAt: ago(MIN) },
      "approved",
    ],
    ["stored approved", { atgRemoteStatus: "approved" as const }, "approved"],
    [
      "closed with nothing sold",
      { atgRemoteStatus: "closed" as const, atgClosedAt: ago(MIN), atgSoldLotCount: 0 },
      "closed_unsold",
    ],
  ])("%s reads %s", (_name, over, atgStep) => {
    expect(saleStaffState(linked(over), NOW)).toEqual({
      runsOn: "lax",
      phase: "draft",
      bucket: "draft",
      atgStep,
    });
  });

  it("names no step for a sale that is not linked", () => {
    expect(
      saleStaffState(lax({ atgLinked: false, atgRemoteStatus: "pending" }), NOW).atgStep,
    ).toBeUndefined();
  });

  it("names no step once LAX has published the sale itself", () => {
    const state = saleStaffState(
      lax({
        status: "scheduled",
        sellingPlatform: "lax",
        atgLinked: true,
        atgRemoteStatus: "pending",
      }),
      NOW,
    );
    expect(state.atgStep).toBeUndefined();
  });
});

describe("saleStaffState: sales ATG owns", () => {
  it("reads upcoming before the start", () => {
    const state = saleStaffState(owned({ startTime: ahead(MIN) }), NOW);
    expect(state).toMatchObject({ runsOn: "atg", phase: "upcoming", bucket: "upcoming" });
  });

  it("reads live from the start, and not before", () => {
    expect(saleStaffState(owned({ startTime: NOW }), NOW).phase).toBe("live");
    expect(saleStaffState(owned({ startTime: ahead(1) }), NOW).phase).toBe("upcoming");
  });

  it("reads live while lots are open, in the live bucket", () => {
    expect(saleStaffState(owned(), NOW)).toEqual({
      runsOn: "atg",
      phase: "live",
      bucket: "live",
      freshness: "fresh",
    });
  });

  it("reads closing once the end time has passed with lots open, still in the live bucket", () => {
    expect(saleStaffState(owned({ endTime: NOW }), NOW)).toMatchObject({
      phase: "closing",
      bucket: "live",
    });
  });

  it("reads bidding closed once ATG reports every lot ended", () => {
    expect(
      saleStaffState(
        owned({ endTime: ago(MIN), atgBiddingClosed: true, atgEndedLotCount: 265 }),
        NOW,
      ),
    ).toMatchObject({ phase: "bidding_closed", bucket: "live" });
  });

  it("reads ended once the auction is closed", () => {
    const state = saleStaffState(
      owned({
        endTime: ago(MIN),
        atgRemoteStatus: "closed",
        atgSoldLotCount: 212,
        atgClosedAt: ago(5 * MIN),
        atgLastPolledAt: ago(MIN),
      }),
      NOW,
    );
    expect(state).toMatchObject({ runsOn: "atg", phase: "ended", bucket: "ended" });
  });

  it.each([undefined, null, "pending", "created", "approved"] as const)(
    "never reads an ATG-owned sale as ended for a remote status of %s",
    (atgRemoteStatus) => {
      // Not reachable through the types: guards a read model that omits the fact.
      const facts = { ...owned(), atgRemoteStatus } as unknown as SaleStaffStateFacts;
      const state = saleStaffState(facts, NOW);
      expect(state.phase).toBe("live");
      expect(state.bucket).toBe("live");
    },
  );

  describe("no lots sent", () => {
    it("reads bidding closed past the end time, never closing for ever", () => {
      const state = saleStaffState(owned({ atgLotCount: 0, endTime: ago(MIN) }), NOW);
      expect(state).toMatchObject({ phase: "bidding_closed", bucket: "live" });
      expect(state.noLotsOnAtg).toBeUndefined();
    });

    it("reads bidding closed at the end time boundary", () => {
      expect(saleStaffState(owned({ atgLotCount: 0, endTime: NOW }), NOW).phase).toBe(
        "bidding_closed",
      );
    });

    it("raises the item while upcoming or live, with the phase unchanged", () => {
      expect(saleStaffState(owned({ atgLotCount: 0, startTime: ahead(MIN) }), NOW)).toMatchObject({
        phase: "upcoming",
        noLotsOnAtg: true,
      });
      expect(saleStaffState(owned({ atgLotCount: 0 }), NOW)).toMatchObject({
        phase: "live",
        noLotsOnAtg: true,
      });
    });

    it("is not raised once the end time has passed: ready to close covers it", () => {
      expect(
        saleStaffState(owned({ atgLotCount: 0, endTime: ago(MIN) }), NOW).noLotsOnAtg,
      ).toBeUndefined();
    });

    it("is not raised when the lot count is unknown or the sale has lots", () => {
      expect(saleStaffState(owned({ atgLotCount: undefined }), NOW).noLotsOnAtg).toBeUndefined();
      expect(saleStaffState(owned(), NOW).noLotsOnAtg).toBeUndefined();
    });

    it("does not change the shared public phase", () => {
      expect(atgSalePhaseOf({ startTime: ago(MIN), endTime: ago(1), ended: false }, NOW)).toBe(
        "closing",
      );
    });
  });

  describe("freshness", () => {
    const polled = (ms: number) =>
      owned({ atgLastPolledAt: ago(ms), atgPublishedAt: ago(ms + MIN) });

    it.each([
      ["just checked", 0, "fresh"],
      ["10 minutes ago", ATG_FRESH_MAX_AGE_MS, "fresh"],
      ["just over 10 minutes", ATG_FRESH_MAX_AGE_MS + 1, "late"],
      ["60 minutes ago", ATG_STALE_AFTER_MS, "late"],
      ["just over 60 minutes", ATG_STALE_AFTER_MS + 1, "stale"],
    ] as const)("%s is %s", (_name, age, freshness) => {
      expect(saleStaffState(polled(age), NOW).freshness).toBe(freshness);
    });

    it("shows the not confirmed overlay only when stale", () => {
      expect(saleStaffState(polled(ATG_STALE_AFTER_MS), NOW).overlay).toBeUndefined();
      expect(saleStaffState(polled(ATG_STALE_AFTER_MS + 1), NOW).overlay).toBe("not_confirmed");
    });

    it("measures from the later of publish and last poll", () => {
      const justPublished = owned({
        atgPublishedAt: ago(MIN),
        atgLastPolledAt: ago(5 * 60 * MIN),
      });
      expect(saleStaffState(justPublished, NOW).freshness).toBe("fresh");
      const neverPolled = owned({ atgPublishedAt: ago(5 * 60 * MIN), atgLastPolledAt: null });
      expect(saleStaffState(neverPolled, NOW).freshness).toBe("stale");
    });

    it("is not judged with nothing to measure from", () => {
      const state = saleStaffState(owned({ atgPublishedAt: null, atgLastPolledAt: null }), NOW);
      expect(state.freshness).toBeUndefined();
      expect(state.overlay).toBeUndefined();
    });

    it("is not judged where ATG sync is off, however old the check", () => {
      const state = saleStaffState(
        owned({ atgSyncEnabled: false, atgLastPolledAt: ago(30 * 24 * 60 * MIN) }),
        NOW,
      );
      expect(state.freshness).toBe("sync_off");
      expect(state.overlay).toBeUndefined();
      expect(state.phase).toBe("live");
    });

    it("is judged for a week after close, and not after", () => {
      const closed = (closedAgo: number) =>
        owned({
          endTime: ago(closedAgo + MIN),
          atgRemoteStatus: "closed",
          atgSoldLotCount: 10,
          atgClosedAt: ago(closedAgo),
          atgLastPolledAt: ago(closedAgo),
        });
      expect(saleStaffState(closed(ATG_POLL_AFTER_CLOSE_MS), NOW).freshness).toBe("stale");
      expect(saleStaffState(closed(ATG_POLL_AFTER_CLOSE_MS + 1), NOW).freshness).toBeUndefined();
    });

    it("never moves the bucket: a stale sale whose end time passes goes live to closing", () => {
      const stale = { atgLastPolledAt: ago(3 * 60 * MIN), atgPublishedAt: ago(4 * 60 * MIN) };
      const before = saleStaffState(owned({ ...stale, endTime: ahead(MIN) }), NOW);
      const after = saleStaffState(owned({ ...stale, endTime: ago(MIN) }), NOW);
      expect(before).toMatchObject({ phase: "live", bucket: "live", overlay: "not_confirmed" });
      expect(after).toMatchObject({ phase: "closing", bucket: "live", overlay: "not_confirmed" });
    });

    it("keeps the bucket of every phase when stale", () => {
      const stale = { atgLastPolledAt: ago(3 * 60 * MIN), atgPublishedAt: ago(4 * 60 * MIN) };
      const fresh = {};
      for (const over of [
        { startTime: ahead(MIN) },
        { endTime: ago(MIN) },
        { endTime: ago(MIN), atgBiddingClosed: true },
        { atgLotCount: 0, endTime: ago(MIN) },
      ]) {
        expect(saleStaffState(owned({ ...over, ...stale }), NOW).bucket).toBe(
          saleStaffState(owned({ ...over, ...fresh }), NOW).bucket,
        );
      }
    });
  });

  describe("changed on ATG", () => {
    it("applies when ATG no longer shows the auction as published", () => {
      const state = saleStaffState(
        owned({ atgRemotePublished: false, atgRemoteCheckedAt: ago(MIN) }),
        NOW,
      );
      expect(state).toMatchObject({ phase: "live", bucket: "live", overlay: "changed_on_atg" });
    });

    it("applies when ATG answered that it does not have the auction", () => {
      const state = saleStaffState(owned({ atgRemoteMissingAt: ago(MIN) }), NOW);
      expect(state.overlay).toBe("changed_on_atg");
    });

    it("does not apply when the read has not happened or ATG still publishes it", () => {
      expect(saleStaffState(owned({ atgRemotePublished: null }), NOW).overlay).toBeUndefined();
      expect(saleStaffState(owned({ atgRemotePublished: true }), NOW).overlay).toBeUndefined();
      expect(saleStaffState(owned({ atgRemoteMissingAt: null }), NOW).overlay).toBeUndefined();
    });

    it("wins over not confirmed", () => {
      const state = saleStaffState(
        owned({
          atgRemotePublished: false,
          atgLastPolledAt: ago(3 * 60 * MIN),
          atgPublishedAt: ago(4 * 60 * MIN),
        }),
        NOW,
      );
      expect(state.overlay).toBe("changed_on_atg");
      expect(state.freshness).toBe("stale");
    });

    it("never applies to an auction LAX has closed", () => {
      const closed = owned({
        endTime: ago(MIN),
        atgRemoteStatus: "closed",
        atgSoldLotCount: 10,
        atgClosedAt: ago(MIN),
        atgRemotePublished: false,
        atgRemoteMissingAt: ago(MIN),
      });
      const state = saleStaffState(closed, NOW);
      expect(state.overlay).toBeUndefined();
      expect(state.phase).toBe("ended");
    });

    it("never moves the bucket", () => {
      for (const over of [{ startTime: ahead(MIN) }, { endTime: ago(MIN) }, {}]) {
        expect(saleStaffState(owned({ ...over, atgRemotePublished: false }), NOW).bucket).toBe(
          saleStaffState(owned(over), NOW).bucket,
        );
      }
    });
  });
});

describe("saleNeedsSetup", () => {
  const complete: SaleSetupFacts = {
    status: "draft",
    startTime: ahead(MIN),
    endTime: ahead(2 * MIN),
    deliveryMode: "online",
    hasVenue: false,
    lotCount: 3,
  };

  it("is false for a finished draft", () => {
    expect(saleNeedsSetup(complete)).toBe(false);
  });

  it("is false for any status but draft", () => {
    expect(saleNeedsSetup({ ...complete, status: "scheduled", lotCount: 0 })).toBe(false);
  });

  it("is true with no lots, or without dates", () => {
    expect(saleNeedsSetup({ ...complete, lotCount: 0 })).toBe(true);
    expect(saleNeedsSetup({ ...complete, startTime: null })).toBe(true);
    expect(saleNeedsSetup({ ...complete, endTime: undefined })).toBe(true);
  });

  it("is true for an onsite sale with no venue, and false with one", () => {
    expect(saleNeedsSetup({ ...complete, deliveryMode: "onsite" })).toBe(true);
    expect(saleNeedsSetup({ ...complete, deliveryMode: "onsite", hasVenue: true })).toBe(false);
  });

  describe("sales ATG owns or holds", () => {
    const empty = { ...complete, lotCount: 0 };

    it("leaves out a sale ATG owns", () => {
      expect(saleNeedsSetup({ ...empty, sellingPlatform: "atg" })).toBe(false);
    });

    it.each(["pending", "created", "approved", "published"] as const)(
      "leaves out a sale held on ATG as %s",
      (atgRemoteStatus) => {
        expect(saleNeedsSetup({ ...empty, atgLinked: true, atgRemoteStatus })).toBe(false);
      },
    );

    it("does not leave out a sale that is not linked", () => {
      expect(saleNeedsSetup({ ...empty, atgLinked: false, atgRemoteStatus: "pending" })).toBe(true);
    });

    describe("an ATG auction that ended with nothing sold", () => {
      const closedAt = ago(60 * MIN);
      const unsold = {
        ...empty,
        atgLinked: true,
        atgRemoteStatus: "closed" as const,
        atgClosedAt: closedAt,
      };

      it("is left out until staff give the sale a start time after the close", () => {
        expect(saleNeedsSetup({ ...unsold, startTime: ago(120 * MIN) })).toBe(false);
        expect(saleNeedsSetup({ ...unsold, startTime: closedAt })).toBe(false);
        expect(saleNeedsSetup({ ...unsold, startTime: ahead(MIN) })).toBe(true);
      });

      it("is left out when the close time is not known", () => {
        expect(saleNeedsSetup({ ...unsold, atgClosedAt: null })).toBe(false);
      });
    });
  });
});

describe("staffSaleBucketOfStatus", () => {
  it.each([
    ["draft", "draft"],
    ["scheduled", "upcoming"],
    ["active", "live"],
    ["ended", "ended"],
    ["cancelled", "cancelled"],
  ] as const)("puts a %s sale in %s", (status, bucket) => {
    expect(staffSaleBucketOfStatus(status)).toBe(bucket);
  });

  it("agrees with the rule for every sale LAX runs", () => {
    for (const status of ["draft", "scheduled", "active", "ended", "cancelled"] as const) {
      expect(saleStaffState(lax({ status }), NOW).bucket).toBe(staffSaleBucketOfStatus(status));
    }
  });

  it("names every bucket once", () => {
    expect(new Set(STAFF_SALE_BUCKETS).size).toBe(STAFF_SALE_BUCKETS.length);
  });
});
