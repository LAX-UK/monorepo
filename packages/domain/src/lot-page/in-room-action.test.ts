import { describe, expect, it } from "vitest";
import { IN_ROOM_COPY, type InRoomActionInput, resolveInRoomAction } from "./in-room-action.js";
import { LOT_LIFECYCLE_COPY, type LotLifecycleKind, lotLifecycleCopy } from "./lifecycle-copy.js";
import { resolveLotAction } from "./lot-action.js";

function input(over: Partial<InRoomActionInput> = {}): InRoomActionInput {
  return {
    lifecycle: "inRoomUpcoming",
    signedIn: true,
    registrationRequired: true,
    registration: "approved",
    identityVerified: true,
    absenteeMax: null,
    telephone: "none",
    format: { money: (amount) => `£${amount}` },
    ...over,
  };
}

describe("in-room lifecycle copy", () => {
  it("before the sale: info badge, starting bid, a sale-start clock, the in-room action", () => {
    expect(lotLifecycleCopy("inRoomUpcoming")).toMatchObject({
      badge: { label: "In the room", tone: "info", dot: false },
      headlineLabel: "Starting bid",
      headline: "starting",
      timeLine: "opens",
      action: "in_room",
    });
  });

  it.each(["inRoomLive", "inRoomOnBlock"] as const)(
    "%s: neutral live badge, no closing clock",
    (k) => {
      expect(lotLifecycleCopy(k)).toMatchObject({
        badge: { label: "Live · In the room", tone: "neutral", dot: true },
        headline: "current",
        headlineLabel: "Current bid",
        headlineLabelBeforeBids: "Starting bid",
        timeLine: "none",
      });
    },
  );

  it("no in-room lifecycle ever closes on a clock or offers an online bid", () => {
    for (const k of ["inRoomUpcoming", "inRoomLive", "inRoomOnBlock"] as const) {
      expect(lotLifecycleCopy(k).timeLine).not.toBe("closes");
      expect(["bid", "bid_and_watch_saleroom", "register_or_set_maximum"]).not.toContain(
        lotLifecycleCopy(k).action,
      );
    }
  });

  it("on the block there is no action", () => {
    expect(lotLifecycleCopy("inRoomOnBlock").action).toBe("none");
  });

  it("online and hybrid rows are unchanged", () => {
    const frozen: Partial<Record<LotLifecycleKind, [string, string, string, string]>> = {
      scheduled: ["Opens soon", "opens", "register_or_set_maximum", "Starting bid"],
      live: ["Live", "closes", "bid", "Current bid"],
      extended: ["Extended", "closes", "bid", "Current bid"],
      closing: ["Closing", "closes", "bid_disabled", "Current bid"],
      liveSaleroom: ["Live · In the room", "none", "bid_and_watch_saleroom", "Current bid"],
      saleroomPaused: ["Paused", "none", "bid_disabled", "Current bid"],
      endedSold: ["Sold", "ended", "get_artist_alerts", "Sold for"],
      endedNoSale: ["Not sold", "ended", "enquire", "Estimate"],
      endedPending: ["Ended", "ended", "none", "Ended"],
      withdrawn: ["Withdrawn", "none", "back_to_sale", "No price"],
    };
    for (const [kind, [label, time, action, headline]] of Object.entries(frozen)) {
      const copy = LOT_LIFECYCLE_COPY[kind as LotLifecycleKind];
      expect([copy.badge.label, copy.timeLine, copy.action, copy.headlineLabel]).toEqual([
        label,
        time,
        action,
        headline,
      ]);
    }
  });
});

describe("resolveLotAction for in-room lots", () => {
  it("resolves to in_room whoever is looking", () => {
    for (const signedIn of [true, false]) {
      expect(
        resolveLotAction({
          lifecycle: "inRoomUpcoming",
          signedIn,
          registrationRequired: true,
          registration: "none",
        }),
      ).toBe("in_room");
    }
  });

  it("resolves to none on the block", () => {
    expect(
      resolveLotAction({
        lifecycle: "inRoomOnBlock",
        signedIn: true,
        registrationRequired: false,
        registration: "approved",
      }),
    ).toBe("none");
  });
});

describe("resolveInRoomAction", () => {
  it("before the sale: absentee main, telephone second, no online bidding", () => {
    expect(resolveInRoomAction(input())).toEqual({
      primary: { intent: "absentee", label: "Leave an absentee bid" },
      secondary: { intent: "telephone", label: "Book a telephone line" },
      help: "There is no online bidding in this sale.",
      lines: [],
    });
  });

  it("once the sale has started, absentee and booking are closed and the bidder calls us", () => {
    expect(resolveInRoomAction(input({ saleStarted: true }))).toEqual({
      primary: null,
      secondary: null,
      help: IN_ROOM_COPY.callToBid,
      lines: [],
    });
    expect(resolveInRoomAction(input({ saleStarted: false })).primary?.intent).toBe("absentee");
  });

  it("signed out: sign in to take part, with the help sentence", () => {
    expect(resolveInRoomAction(input({ signedIn: false }))).toEqual({
      primary: { intent: "sign_in", label: "Sign in to take part" },
      secondary: null,
      help: "There is no online bidding in this sale.",
      lines: [],
    });
  });

  it("live, not yet offered: no buttons, call client services", () => {
    expect(resolveInRoomAction(input({ lifecycle: "inRoomLive" }))).toEqual({
      primary: null,
      secondary: null,
      help: "Call client services to bid by telephone.",
      lines: [],
    });
  });

  it("live, signed out: the same sentence, with nothing to sign in for", () => {
    const action = resolveInRoomAction(input({ lifecycle: "inRoomLive", signedIn: false }));
    expect(action.primary).toBeNull();
    expect(action.help).toBe(IN_ROOM_COPY.callToBid);
  });

  it("live: a standing absentee bid or telephone line still reads under the sentence", () => {
    const action = resolveInRoomAction(
      input({ lifecycle: "inRoomLive", telephone: "booked", absenteeMax: "3000.00" }),
    );
    expect(action.lines.map((l) => l.kind)).toEqual(["absentee_set", "telephone_booked"]);
  });

  it("on the block: no action and no help", () => {
    expect(resolveInRoomAction(input({ lifecycle: "inRoomOnBlock" }))).toEqual({
      primary: null,
      secondary: null,
      help: null,
      lines: [],
    });
  });

  it("not registered: Register for this sale leads", () => {
    const action = resolveInRoomAction(input({ registration: "none" }));
    expect(action.primary).toEqual({ intent: "register", label: "Register for this sale" });
    expect(action.secondary).toBeNull();
    expect(action.lines).toEqual([
      { kind: "register", text: "Register for this sale", tone: "neutral" },
    ]);
  });

  it("registration pending: a line and nothing to press", () => {
    const action = resolveInRoomAction(input({ registration: "pending" }));
    expect(action.primary).toBeNull();
    expect(action.lines).toEqual([
      { kind: "registration_pending", text: "Registration pending", tone: "neutral" },
    ]);
  });

  it("registration declined: nothing to press and no line", () => {
    const action = resolveInRoomAction(input({ registration: "declined" }));
    expect(action.primary).toBeNull();
    expect(action.secondary).toBeNull();
  });

  it("not verified: Verify your identity to bid, as a warning", () => {
    const action = resolveInRoomAction(input({ identityVerified: false }));
    expect(action.primary).toEqual({ intent: "verify", label: "Verify your identity to bid" });
    expect(action.lines).toEqual([
      { kind: "verify", text: "Verify your identity to bid", tone: "warning" },
    ]);
  });

  it("a sale that needs no registration skips the register step", () => {
    const action = resolveInRoomAction(
      input({ registrationRequired: false, registration: "none" }),
    );
    expect(action.primary?.intent).toBe("absentee");
  });

  it("absentee bid set: up to the viewer's ceiling, in success", () => {
    expect(resolveInRoomAction(input({ absenteeMax: "5000" })).lines).toEqual([
      { kind: "absentee_set", text: "Absentee bid set: up to £5000", tone: "success" },
    ]);
  });

  it("telephone line requested is info, then booked is success", () => {
    expect(resolveInRoomAction(input({ telephone: "requested" })).lines).toEqual([
      { kind: "telephone_requested", text: "Telephone line requested", tone: "info" },
    ]);
    expect(resolveInRoomAction(input({ telephone: "booked" })).lines).toEqual([
      { kind: "telephone_booked", text: "Telephone line booked", tone: "success" },
    ]);
  });

  it("absentee and telephone lines read together, absentee first", () => {
    const kinds = resolveInRoomAction(input({ absenteeMax: "900", telephone: "booked" })).lines.map(
      (l) => l.kind,
    );
    expect(kinds).toEqual(["absentee_set", "telephone_booked"]);
  });

  it("the viewer's standing still shows on the block", () => {
    const action = resolveInRoomAction(
      input({ lifecycle: "inRoomOnBlock", telephone: "booked", absenteeMax: "100" }),
    );
    expect(action.primary).toBeNull();
    expect(action.lines.map((l) => l.kind)).toEqual(["absentee_set", "telephone_booked"]);
  });

  it("other lifecycles have no in-room action", () => {
    expect(resolveInRoomAction(input({ lifecycle: "live" }))).toEqual({
      primary: null,
      secondary: null,
      help: null,
      lines: [],
    });
  });
});
