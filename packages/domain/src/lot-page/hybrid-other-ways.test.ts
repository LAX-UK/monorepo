import { describe, expect, it } from "vitest";
import { type HybridOtherWaysInput, resolveHybridOtherWays } from "./hybrid-other-ways.js";
import { IN_ROOM_COPY } from "./in-room-action.js";

function input(over: Partial<HybridOtherWaysInput> = {}): HybridOtherWaysInput {
  return {
    lifecycle: "scheduled",
    saleStarted: false,
    signedIn: true,
    registrationRequired: true,
    registration: "approved",
    identityVerified: true,
    telephone: "none",
    ...over,
  };
}

describe("resolveHybridOtherWays", () => {
  it("before the sale starts, offers a telephone line and nothing that repeats the maximum", () => {
    const ways = resolveHybridOtherWays(input());
    expect(ways).toEqual({
      telephone: { intent: "telephone", label: IN_ROOM_COPY.telephone },
      help: null,
      lines: [],
    });
  });

  it.each(["live", "extended", "liveSaleroom", "saleroomPaused"] as const)(
    "%s: lines are closed, so the bidder is asked to call",
    (lifecycle) => {
      expect(resolveHybridOtherWays(input({ lifecycle }))).toEqual({
        telephone: null,
        help: IN_ROOM_COPY.callToBid,
        lines: [],
      });
    },
  );

  it("a scheduled lot whose sale time has passed asks the bidder to call", () => {
    expect(resolveHybridOtherWays(input({ saleStarted: true }))?.help).toBe(IN_ROOM_COPY.callToBid);
  });

  it.each(["requested", "booked"] as const)(
    "a %s line is shown as a standing line, with no second request",
    (telephone) => {
      const ways = resolveHybridOtherWays(input({ telephone }));
      expect(ways?.telephone).toBeNull();
      expect(ways?.lines.map((line) => line.kind)).toEqual([`telephone_${telephone}`]);
    },
  );

  it("keeps the standing line once the sale has started", () => {
    const ways = resolveHybridOtherWays(input({ lifecycle: "liveSaleroom", telephone: "booked" }));
    expect(ways?.lines).toHaveLength(1);
    expect(ways?.help).toBe(IN_ROOM_COPY.callToBid);
  });

  it("leaves the group out until the online bid's own steps are done", () => {
    expect(resolveHybridOtherWays(input({ signedIn: false }))).toBeNull();
    expect(resolveHybridOtherWays(input({ registration: "pending" }))).toBeNull();
    expect(resolveHybridOtherWays(input({ registration: "none" }))).toBeNull();
    expect(resolveHybridOtherWays(input({ identityVerified: false }))).toBeNull();
  });

  it("needs no registration where the sale asks for none", () => {
    expect(
      resolveHybridOtherWays(input({ registrationRequired: false, registration: "none" }))
        ?.telephone,
    ).not.toBeNull();
  });

  it.each(["endedSold", "endedNoSale", "preLaunch", "withdrawn", "inRoomLive", "closing"] as const)(
    "%s: nothing",
    (lifecycle) => {
      expect(resolveHybridOtherWays(input({ lifecycle }))).toBeNull();
    },
  );
});
