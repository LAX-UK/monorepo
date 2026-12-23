import { describe, expect, it } from "vitest";
import {
  ATG_ATTENTION_KINDS,
  ATG_DATES_TOLERANCE_MS,
  atgAttentionKindsOf,
  atgDatesDiffer,
  tallyAtgAttention,
} from "./sale-atg-attention.js";
import {
  type AtgOwnedStaffStateFacts,
  type SaleStaffStateFacts,
  saleStaffState,
} from "./sale-staff-state.js";

const NOW = new Date("2026-12-13T18:00:00Z");
const MIN = 60_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const ahead = (ms: number) => new Date(NOW.getTime() + ms);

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

const kinds = (facts: SaleStaffStateFacts) =>
  atgAttentionKindsOf(saleStaffState(facts, NOW), facts);

describe("atgAttentionKindsOf", () => {
  it("raises nothing for a healthy live sale", () => {
    expect(kinds(owned())).toEqual([]);
  });

  it("raises nothing for a sale ATG does not own", () => {
    const facts: SaleStaffStateFacts = {
      status: "draft",
      startTime: ahead(MIN),
      endTime: ahead(2 * MIN),
      sellingPlatform: "free",
      atgSyncEnabled: true,
    };
    expect(kinds(facts)).toEqual([]);
  });

  it("is ready to close once every lot has ended and the auction is still published", () => {
    expect(
      kinds(owned({ endTime: ago(MIN), atgBiddingClosed: true, atgEndedLotCount: 265 })),
    ).toEqual(["ready_to_close"]);
  });

  it("is ready to close when no lots were sent and the end time has passed", () => {
    expect(kinds(owned({ endTime: ago(MIN), atgLotCount: 0 }))).toEqual(["ready_to_close"]);
  });

  it("is not ready to close while lots are still open past the end time", () => {
    expect(kinds(owned({ endTime: ago(MIN), atgEndedLotCount: 120 }))).toEqual([]);
  });

  it("is not ready to close once the auction is closed", () => {
    expect(
      kinds(
        owned({
          atgRemoteStatus: "closed",
          atgClosedAt: ago(MIN),
          endTime: ago(2 * MIN),
          atgBiddingClosed: true,
        }),
      ),
    ).toEqual([]);
  });

  it("has no lots sent while the sale is upcoming or live", () => {
    expect(kinds(owned({ atgLotCount: 0 }))).toEqual(["no_lots_sent"]);
    expect(
      kinds(owned({ atgLotCount: 0, startTime: ahead(MIN), endTime: ahead(2 * MIN) })),
    ).toEqual(["no_lots_sent"]);
  });

  it("is changed on ATG when ATG no longer shows the auction as published", () => {
    expect(kinds(owned({ atgRemotePublished: false }))).toEqual(["changed_on_atg"]);
    expect(kinds(owned({ atgRemoteMissingAt: ago(MIN) }))).toEqual(["changed_on_atg"]);
  });

  it("is not confirmed once the last check is over an hour old", () => {
    expect(
      kinds(owned({ atgLastPolledAt: ago(61 * MIN), atgPublishedAt: ago(120 * MIN) })),
    ).toEqual(["not_confirmed"]);
  });

  it("is not late or fresh enough to raise anything at the 60 minute mark", () => {
    expect(kinds(owned({ atgLastPolledAt: ago(60 * MIN) }))).toEqual([]);
  });

  it("is never not confirmed where sync is off", () => {
    expect(kinds(owned({ atgLastPolledAt: ago(300 * MIN), atgSyncEnabled: false }))).toEqual([]);
  });

  it("puts changed on ATG in front of not confirmed: a sale is one or the other", () => {
    expect(kinds(owned({ atgLastPolledAt: ago(120 * MIN), atgRemotePublished: false }))).toEqual([
      "changed_on_atg",
    ]);
  });

  it("can be ready to close and changed on ATG at once", () => {
    expect(
      kinds(
        owned({
          endTime: ago(MIN),
          atgBiddingClosed: true,
          atgEndedLotCount: 265,
          atgRemotePublished: false,
        }),
      ),
    ).toEqual(["ready_to_close", "changed_on_atg"]);
  });
});

describe("tallyAtgAttention", () => {
  const read = (saleId: string, facts: SaleStaffStateFacts) => ({
    saleId,
    facts,
    state: saleStaffState(facts, NOW),
  });

  it("counts each kind and names the sale only while exactly one waits", () => {
    const tally = tallyAtgAttention([
      read("a", owned({ endTime: ago(MIN), atgBiddingClosed: true, atgEndedLotCount: 265 })),
      read("b", owned({ endTime: ago(MIN), atgLotCount: 0 })),
      read("c", owned({ atgRemotePublished: false })),
      read("d", owned()),
    ]);
    expect(tally.ready_to_close).toEqual({ count: 2, saleIds: ["a", "b"] });
    expect(tally.changed_on_atg).toEqual({ count: 1, saleIds: ["c"] });
    expect(tally.not_confirmed).toEqual({ count: 0, saleIds: [] });
    expect(tally.no_lots_sent).toEqual({ count: 0, saleIds: [] });
  });

  it("has every kind at zero for no sales", () => {
    const tally = tallyAtgAttention([]);
    expect(Object.keys(tally)).toEqual([...ATG_ATTENTION_KINDS]);
    expect(Object.values(tally).every((entry) => entry.count === 0)).toBe(true);
  });
});

describe("atgDatesDiffer", () => {
  const differ = (facts: AtgOwnedStaffStateFacts | SaleStaffStateFacts) =>
    atgDatesDiffer(facts, saleStaffState(facts, NOW));
  const start = new Date("2026-12-12T18:00:00Z");
  const end = new Date("2026-12-13T19:00:00Z");
  const sale = (over: Partial<AtgOwnedStaffStateFacts> = {}) =>
    owned({ startTime: start, endTime: end, ...over });

  it("is false when ATG's dates have not been read", () => {
    expect(differ(sale())).toBe(false);
    expect(differ(sale({ atgRemoteStartsAt: null, atgRemoteEndsAt: null }))).toBe(false);
  });

  it("is false for the same instants in another format", () => {
    expect(
      differ(
        sale({
          atgRemoteStartsAt: "2026-12-12T20:00:00+02:00",
          atgRemoteEndsAt: end.toISOString(),
        }),
      ),
    ).toBe(false);
  });

  it("allows up to a minute and flags more", () => {
    const near = new Date(end.getTime() + ATG_DATES_TOLERANCE_MS);
    const far = new Date(end.getTime() + ATG_DATES_TOLERANCE_MS + 1);
    expect(differ(sale({ atgRemoteEndsAt: near }))).toBe(false);
    expect(differ(sale({ atgRemoteEndsAt: far }))).toBe(true);
  });

  it("flags a different start on its own", () => {
    expect(differ(sale({ atgRemoteStartsAt: new Date(start.getTime() - 3_600_000) }))).toBe(true);
  });

  it("does not call an extended end a difference once the first lot has ended", () => {
    // The end time has passed and lots are still closing: ATG's end moves as lots extend.
    const closing = sale({
      endTime: ago(MIN),
      atgEndedLotCount: 100,
      atgRemoteEndsAt: new Date(NOW.getTime() + 30 * MIN),
    });
    expect(saleStaffState(closing, NOW).phase).toBe("closing");
    expect(differ(closing)).toBe(false);
  });

  it("still compares the start once the sale is closing", () => {
    const closing = sale({
      endTime: ago(MIN),
      atgEndedLotCount: 100,
      atgRemoteStartsAt: new Date(start.getTime() - 3_600_000),
    });
    expect(differ(closing)).toBe(true);
  });

  it("ignores a closed auction", () => {
    expect(
      differ(
        sale({
          atgRemoteStatus: "closed",
          atgRemoteEndsAt: new Date(end.getTime() + 3_600_000),
        }),
      ),
    ).toBe(false);
  });

  it("ignores a sale ATG does not own", () => {
    expect(
      differ({
        status: "draft",
        startTime: start,
        endTime: end,
        sellingPlatform: "free",
        atgSyncEnabled: true,
        atgRemoteEndsAt: new Date(end.getTime() + 3_600_000),
      }),
    ).toBe(false);
  });
});
