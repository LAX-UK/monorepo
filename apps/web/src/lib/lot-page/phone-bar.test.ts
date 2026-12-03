import type { LotLifecycleKind } from "@auction/domain";
import { describe, expect, it } from "vitest";
import { type LotPageViewInput, buildLotPageView } from "./build-lot-page-view";
import { NO_LOT_VIEWER } from "./lot-viewer";
import { buildPhoneBarSummary, lotShowsPhoneBar } from "./phone-bar";

const NOW = new Date("2026-11-01T12:00:00Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function view(over: Partial<LotPageViewInput> = {}) {
  return buildLotPageView({
    lifecycle: "live",
    now: NOW,
    msLeft: 2 * DAY + 14 * HOUR,
    startsAt: "2026-10-30T18:00:00Z",
    endsAt: "2026-11-04T02:00:00Z",
    amounts: { starting: "4200.00", current: "7000.00", hammer: null, soldForWithPremium: null },
    estimate: { low: "6000", high: "9000" },
    bidCount: 6,
    reserve: "met",
    nextBid: "7250.00",
    extendedByMs: null,
    saleroom: null,
    signedIn: true,
    viewer: { ...NO_LOT_VIEWER, registration: "approved" },
    ...over,
  });
}

const summary = (over: Partial<LotPageViewInput> = {}) =>
  buildPhoneBarSummary(view(over), NOW.getTime());

describe("phone bar summary", () => {
  it("live: the current bid and the time left in words and as a short form", () => {
    expect(summary()).toMatchObject({
      label: "Current bid",
      labelTone: "neutral",
      amount: "£7,000",
      line: { words: "2d 14h 00m 00s left", compact: "2d 14h 00m 00s", tone: "calm", clock: true },
    });
  });

  it("the final hour reads as a clock with seconds, in the soon tone", () => {
    const line = summary({ msLeft: 42 * MINUTE + 9_000 })?.line;
    expect(line).toMatchObject({
      words: "42m 09s left",
      compact: "42m 09s",
      tone: "soon",
      clock: true,
    });
  });

  it("the final two minutes and an extension read as final", () => {
    expect(summary({ msLeft: 90_000 })?.line?.tone).toBe("final");
    expect(summary({ lifecycle: "extended", msLeft: 30 * MINUTE })?.line?.tone).toBe("final");
  });

  it("beyond a week it tells a date, the same in both widths", () => {
    const line = summary({ msLeft: 9 * DAY })?.line;
    expect(line?.words).toBe(line?.compact);
    expect(line?.words).toMatch(/^Closes \w{3} \d{1,2} \w{3}$/);
  });

  it("says where the viewer stands in place of the price label", () => {
    const at = (position: "leading" | "outbid" | "maximum_set") =>
      buildPhoneBarSummary(view(), NOW.getTime(), position);
    expect(at("outbid")).toMatchObject({ label: "Outbid", labelTone: "warning", amount: "£7,000" });
    expect(at("leading")).toMatchObject({ label: "You're leading", labelTone: "success" });
    expect(at("maximum_set")?.label).toBe("Maximum set");
  });

  it("a lot with no bids yet shows the starting bid", () => {
    const result = summary({
      amounts: { starting: "4200.00", current: "4200.00", hammer: null, soldForWithPremium: null },
      bidCount: 0,
    });
    expect(result?.label).toBe("Starting bid");
    expect(result?.amount).toBe("£4,200");
  });

  it("upcoming: starting bid and when it opens", () => {
    const result = summary({ lifecycle: "scheduled", msLeft: 9 * HOUR });
    expect(result).toMatchObject({
      label: "Starting bid",
      line: { words: "Opens in 9h 00m 00s", compact: "9h 00m 00s", clock: true },
    });
    expect(summary({ lifecycle: "scheduled", msLeft: 9 * DAY })?.line?.words).toMatch(/^Opens /);
  });

  it("in the room there is no clock", () => {
    expect(summary({ lifecycle: "liveSaleroom", msLeft: null })?.line).toEqual({
      words: "In the room",
      compact: "In the room",
      tone: "calm",
      clock: false,
    });
  });

  it("in the room, the bar says how many lots away once the room is known", () => {
    const strip = {
      onBlock: false,
      lotsAway: 3,
      headline: "Lot 9 is on the block now",
      detail: "This lot is 3 lots away",
      orderOfSaleHref: null,
      watchHref: null,
      thumbnail: null,
    };
    const lifecycle = "inRoomLive";
    expect(summary({ lifecycle, msLeft: null, roomStrip: strip })?.line?.words).toBe(
      "In the room · 3 lots away",
    );
    const next = summary({ lifecycle, msLeft: null, roomStrip: { ...strip, lotsAway: 1 } });
    expect(next?.line?.words).toBe("In the room · 1 lot away");
  });

  it("on the block: the current bid, said to be on the block, with a way to watch", () => {
    const strip = {
      onBlock: true,
      lotsAway: null,
      headline: "On the block now",
      detail: null,
      orderOfSaleHref: null,
      watchHref: "#sale-stream",
      thumbnail: null,
    };
    const result = summary({
      lifecycle: "inRoomOnBlock",
      msLeft: null,
      amounts: { starting: "2000.00", current: "2600.00", hammer: null, soldForWithPremium: null },
      bidCount: 3,
      roomStrip: strip,
    });
    expect(result).toMatchObject({
      label: "Current bid",
      amount: "£2,600",
      line: { words: "On the block now" },
      watchHref: "#sale-stream",
    });
  });

  it("on the block with no bids yet: the starting bid, in the price block's own words", () => {
    const result = summary({
      lifecycle: "inRoomOnBlock",
      msLeft: null,
      amounts: { starting: "2000.00", current: "2000.00", hammer: null, soldForWithPremium: null },
      bidCount: 0,
      roomStrip: {
        onBlock: true,
        lotsAway: null,
        headline: "On the block now",
        detail: null,
        orderOfSaleHref: null,
        watchHref: null,
        thumbnail: null,
      },
    });
    expect(result).toMatchObject({
      label: "Starting bid",
      amount: "£2,000",
      line: { words: "On the block now" },
    });
  });

  it("offers no Watch when the page has no stream", () => {
    const result = summary({ lifecycle: "inRoomLive", msLeft: null, roomStrip: null });
    expect(result?.watchHref).toBeNull();
  });

  it("won and unpaid: the way to pay, with when", () => {
    const won = view({
      lifecycle: "endedSold",
      msLeft: null,
      amounts: {
        starting: "4200.00",
        current: "8000.00",
        hammer: "8000.00",
        soldForWithPremium: "10000.00",
      },
      viewer: {
        ...NO_LOT_VIEWER,
        registration: "approved",
        position: "won",
        purchase: { id: "p1", status: "due", dueAt: "2026-11-10T12:00:00Z" },
      },
    });
    expect(lotShowsPhoneBar(won)).toBe(true);
    const result = buildPhoneBarSummary(won, NOW.getTime());
    expect(result).toMatchObject({ label: "You won", amount: "£10,000" });
    expect(result?.line?.words).toMatch(/^Pay by /);
  });

  const HIDDEN: LotLifecycleKind[] = [
    "preLaunch",
    "endedSold",
    "endedNoSale",
    "cancelled",
    "withdrawn",
  ];
  it.each(HIDDEN)("%s has no bar", (lifecycle) => {
    expect(summary({ lifecycle, msLeft: null })).toBeNull();
  });
});

describe("phone bar at and after the close", () => {
  const at = (afterCloseMs: number) =>
    buildPhoneBarSummary(
      view({
        lifecycle: "closing",
        msLeft: 0,
        endsAt: new Date(NOW.getTime() - afterCloseMs).toISOString(),
      }),
      NOW.getTime(),
    )?.line;

  it("says Closing… for the first minute and keeps counting to it", () => {
    expect(at(30_000)).toMatchObject({ words: "Closing…", tone: "final", clock: true });
    expect(at(30_000)?.countdown).toMatchObject({ kind: "closes" });
  });

  it("then says the result is being confirmed, with no verdict and no clock icon", () => {
    expect(at(61_000)).toMatchObject({
      words: "Ended · confirming the result",
      compact: "Confirming result",
      tone: "calm",
      clock: false,
    });
  });

  it("turns exactly a minute past the close, not a millisecond before", () => {
    expect(at(59_999)?.words).toBe("Closing…");
    expect(at(60_000)?.words).toBe("Ended · confirming the result");
  });
});
