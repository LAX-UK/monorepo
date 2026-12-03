import { describe, expect, it } from "vitest";
import { type LotPageViewInput, buildLotPageView } from "./build-lot-page-view";
import { NO_LOT_VIEWER } from "./lot-viewer";
import { buildPhoneBarSummary } from "./phone-bar";

const NOW = new Date("2026-12-02T12:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function input(over: Partial<LotPageViewInput> = {}): LotPageViewInput {
  return {
    lifecycle: "inRoomUpcoming",
    now: NOW,
    msLeft: 2 * DAY + 4 * HOUR + 12 * 60_000 + 33_000,
    startsAt: "2026-12-04T16:12:33Z",
    endsAt: "2026-12-04T20:00:00Z",
    amounts: { starting: "4200.00", current: "4200.00", hammer: null, soldForWithPremium: null },
    estimate: { low: "6000", high: "9000" },
    bidCount: 0,
    reserve: "none",
    nextBid: null,
    extendedByMs: null,
    saleroom: null,
    signedIn: true,
    viewer: { ...NO_LOT_VIEWER, registration: "approved" },
    ...over,
  };
}

describe("an in-room lot before the sale", () => {
  const view = buildLotPageView(input());

  it("badge, headline and the action are the in-room ones", () => {
    expect(view.badge).toEqual({ label: "In the room · Fri 4 Dec", tone: "info", dot: false });
    expect(view.price).toMatchObject({ label: "Starting bid", amountText: "£4,200" });
    expect(view.action).toBe("in_room");
    expect(view.inRoom?.primary?.label).toBe("Leave an absentee bid");
    expect(view.inRoom?.secondary?.label).toBe("Book a telephone line");
    expect(view.inRoom?.help).toBe("There is no online bidding in this sale.");
  });

  it("the time row counts to the sale start", () => {
    const row = view.rows.find((r) => r.label === "Sale starts");
    expect(row).toMatchObject({
      label: "Sale starts",
      value: "in 2d 04h 12m 33s",
      sub: "Fri 4 Dec, 16:12 GMT",
      clock: true,
    });
    expect(row?.countdown?.kind).toBe("opens");
    expect(view.rows.some((r) => r.label === "Closes" || r.label === "Time left")).toBe(false);
  });

  it("ticks seconds just inside seven days, and tells the date beyond", () => {
    const inside = buildLotPageView(input({ msLeft: 7 * DAY }));
    expect(inside.rows.find((r) => r.label === "Sale starts")?.value).toBe("in 7d 00h 00m 00s");
    const beyond = buildLotPageView(input({ msLeft: 8 * DAY, startsAt: "2026-12-10T10:00:00Z" }));
    expect(beyond.rows.find((r) => r.label === "Sale starts")).toMatchObject({
      value: "Thu 10 Dec",
      sub: "10:00 GMT",
    });
  });

  it("absentee closes when the sale starts, not when the auctioneer does", () => {
    const before = buildLotPageView(input({ msLeft: 1_000 }));
    expect(before.inRoom?.primary?.label).toBe("Leave an absentee bid");
    const after = buildLotPageView(input({ msLeft: 0 }));
    expect(after.inRoom?.primary).toBeNull();
    expect(after.inRoom?.secondary).toBeNull();
    expect(after.inRoom?.help).toBe("Call client services to bid by telephone.");
  });

  it("signed out: sign in to take part", () => {
    const out = buildLotPageView(input({ signedIn: false }));
    expect(out.inRoom?.primary).toEqual({ intent: "sign_in", label: "Sign in to take part" });
    expect(out.inRoom?.secondary).toBeNull();
  });

  it("on the sale day the badge says Today", () => {
    const today = buildLotPageView(input({ msLeft: 4 * HOUR, startsAt: "2026-12-02T16:00:00Z" }));
    expect(today.badge.label).toBe("In the room · Today");
    expect(today.inRoom?.primary?.intent).toBe("absentee");
  });

  it("the phone bar counts to the start and offers no bid", () => {
    expect(buildPhoneBarSummary(view, NOW.getTime())?.line?.words).toBe(
      "Sale starts in 2d 04h 12m 33s",
    );
  });

  it("has no history yet, and shows watch and share", () => {
    expect(view.sections).toEqual({ watchShare: true, history: false });
  });
});

describe("an in-room lot with the room running", () => {
  const live = buildLotPageView(
    input({
      lifecycle: "inRoomLive",
      msLeft: null,
      bidCount: 3,
      amounts: { starting: "4200.00", current: "5000.00", hammer: null, soldForWithPremium: null },
    }),
  );

  it("not yet offered: live badge, current bid, the room closes the lot, call to bid", () => {
    expect(live.badge).toEqual({ label: "Live · In the room", tone: "neutral", dot: true });
    expect(live.price).toMatchObject({ label: "Current bid", amountText: "£5,000" });
    const room = live.rows.find((r) => r.label === "Closing");
    expect(room).toMatchObject({
      value: "In the room",
      sub: "The auctioneer closes the lot",
      clock: false,
    });
    expect(room?.countdown).toBeUndefined();
    expect(live.inRoom?.primary).toBeNull();
    expect(live.inRoom?.secondary).toBeNull();
    expect(live.inRoom?.help).toBe("Call client services to bid by telephone.");
  });

  it("starting bid before the first bid", () => {
    const fresh = buildLotPageView(input({ lifecycle: "inRoomLive", msLeft: null }));
    expect(fresh.price.label).toBe("Starting bid");
  });

  it("on the block: the same badge and rows, no action", () => {
    const block = buildLotPageView(
      input({
        lifecycle: "inRoomOnBlock",
        msLeft: null,
        saleroom: { onBlock: true, lotsAway: null },
      }),
    );
    expect(block.badge).toEqual(live.badge);
    expect(block.price.subLine).toBe("On the block now");
    expect(block.inRoom).toMatchObject({ primary: null, secondary: null, help: null });
    expect(block.action).toBe("none");
  });

  it("never offers an online bid", () => {
    for (const lifecycle of ["inRoomUpcoming", "inRoomLive", "inRoomOnBlock"] as const) {
      const v = buildLotPageView(input({ lifecycle, msLeft: null }));
      expect(["bid", "set_maximum", "bid_and_watch_saleroom", "bid_disabled"]).not.toContain(
        v.action,
      );
      expect(v.rows.some((r) => r.countdown?.kind === "closes")).toBe(false);
    }
  });
});

describe("shared states read the same for an in-room lot", () => {
  it("paused, sold, not sold, withdrawn use the shared rows", () => {
    const paused = buildLotPageView(input({ lifecycle: "saleroomPaused", msLeft: null }));
    expect(paused.badge.label).toBe("Paused");
    expect(paused.inRoom).toBeNull();
    const sold = buildLotPageView(
      input({
        lifecycle: "endedSold",
        msLeft: null,
        amounts: {
          starting: "100",
          current: "7000.00",
          hammer: "7000.00",
          soldForWithPremium: null,
        },
      }),
    );
    expect(sold.badge.label).toBe("Sold");
    expect(sold.inRoom).toBeNull();
    expect(buildLotPageView(input({ lifecycle: "endedNoSale", msLeft: null })).badge.label).toBe(
      "Not sold",
    );
    expect(buildLotPageView(input({ lifecycle: "withdrawn", msLeft: null })).badge.label).toBe(
      "Withdrawn",
    );
  });

  it("bidder lines reach the view", () => {
    const v = buildLotPageView(
      input({ inRoomViewer: { identityVerified: true, absenteeMax: "5000", telephone: "booked" } }),
    );
    expect(v.inRoom?.lines.map((l) => l.text)).toEqual([
      "Absentee bid set: up to £5,000",
      "Telephone line booked",
    ]);
  });
});

describe("online and hybrid views are unchanged", () => {
  it("an online live lot has no in-room data and still bids", () => {
    const v = buildLotPageView(
      input({ lifecycle: "live", msLeft: 62 * HOUR, bidCount: 2, nextBid: "4300.00" }),
    );
    expect(v.inRoom).toBeNull();
    expect(v.action).toBe("bid");
    expect(v.rows.at(-1)).toMatchObject({ label: "Time left", clock: true });
  });

  it("an online upcoming lot still says Opens", () => {
    const v = buildLotPageView(
      input({ lifecycle: "scheduled", msLeft: 9 * DAY, startsAt: "2026-12-11T10:00:00Z" }),
    );
    expect(v.badge.label).toBe("Opens Fri 11 Dec");
    expect(v.rows.at(-1)).toMatchObject({ label: "Opens", value: "Fri 11 Dec" });
    expect(v.action).toBe("set_maximum");
    expect(v.inRoom).toBeNull();
  });

  it("a hybrid saleroom lot still offers bid and watch", () => {
    const v = buildLotPageView(
      input({ lifecycle: "liveSaleroom", msLeft: null, saleroom: { onBlock: false, lotsAway: 3 } }),
    );
    expect(v.badge.label).toBe("Live · In the room");
    expect(v.action).toBe("bid_and_watch_saleroom");
    expect(v.actionSurface).toBe("bid_entry");
    expect(v.rows.at(-1)).toMatchObject({ label: "Closing", value: "In the room" });
    expect(v.inRoom).toBeNull();
  });
});

describe("the other ways to bid on a hybrid lot", () => {
  const hybrid = (over: Partial<LotPageViewInput> = {}) =>
    buildLotPageView(
      input({
        lifecycle: "scheduled",
        hybrid: true,
        inRoomViewer: { identityVerified: true, absenteeMax: null, telephone: "none" },
        ...over,
      }),
    );

  it("offers a telephone line under the online action before the sale starts", () => {
    const view = hybrid();
    expect(view.action).toBe("set_maximum");
    expect(view.inRoom).toBeNull();
    expect(view.otherWays?.telephone?.label).toBe("Book a telephone line");
  });

  it("asks the bidder to call once the sale has started", () => {
    const view = hybrid({ lifecycle: "liveSaleroom", msLeft: null });
    expect(view.action).toBe("bid_and_watch_saleroom");
    expect(view.otherWays).toMatchObject({
      telephone: null,
      help: "Call client services to bid by telephone.",
    });
  });

  it("carries the telephone line the viewer holds", () => {
    const view = hybrid({
      inRoomViewer: { identityVerified: true, absenteeMax: null, telephone: "requested" },
    });
    expect(view.otherWays?.lines.map((line) => line.text)).toEqual(["Telephone line requested"]);
  });

  it("waits until the viewer's standing has been read", () => {
    const { inRoomViewer: _unread, ...unread } = {
      ...input({ lifecycle: "scheduled", hybrid: true }),
      inRoomViewer: { identityVerified: true, absenteeMax: null, telephone: "none" as const },
    };
    expect(buildLotPageView(unread).otherWays).toBeNull();
  });

  it("is absent from online-only lots", () => {
    expect(hybrid({ hybrid: false }).otherWays).toBeNull();
  });
});
