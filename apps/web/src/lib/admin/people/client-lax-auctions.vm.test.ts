import { describe, expect, it } from "vitest";
import { buildClientLaxAuctionsView } from "./client-lax-auctions.vm";

const STARTED = { started: true, recordedFrom: "2026-01-11T00:00:00.000Z" } as const;
const JOINED = "2026-01-14T04:49:00.000Z";
const FIRST = "2026-01-14T04:53:00.000Z";
const LAST = "2026-02-24T19:12:00.000Z";

const base = {
  canView: true,
  isStaff: false,
  recording: STARTED,
  joinedAt: null,
  firstSignedInAt: null,
  lastSignedInAt: null,
};

describe("buildClientLaxAuctionsView", () => {
  it("joined via LAX Auctions and signed in: says so in the header and lists both sign-ins", () => {
    expect(
      buildClientLaxAuctionsView({
        ...base,
        joinedAt: JOINED,
        firstSignedInAt: FIRST,
        lastSignedInAt: LAST,
      }),
    ).toEqual({
      visible: true,
      recordedFrom: STARTED.recordedFrom,
      joinedVia: true,
      state: "signed_in",
      firstSignedInAt: FIRST,
      lastSignedInAt: LAST,
    });
  });

  it("an existing account that first signed in there is not marked as joined there", () => {
    const view = buildClientLaxAuctionsView({
      ...base,
      firstSignedInAt: FIRST,
      lastSignedInAt: LAST,
    });
    expect(view).toMatchObject({ visible: true, joinedVia: false, state: "signed_in" });
  });

  it("a single sign-in is both first and last", () => {
    expect(
      buildClientLaxAuctionsView({ ...base, firstSignedInAt: FIRST, lastSignedInAt: FIRST }),
    ).toMatchObject({ firstSignedInAt: FIRST, lastSignedInAt: FIRST });
  });

  it("reads a stray first sign-in without a last as both", () => {
    expect(buildClientLaxAuctionsView({ ...base, firstSignedInAt: FIRST })).toMatchObject({
      state: "signed_in",
      lastSignedInAt: FIRST,
    });
  });

  it("joined but not finished: joined line, no sign-in dates", () => {
    expect(buildClientLaxAuctionsView({ ...base, joinedAt: JOINED })).toMatchObject({
      visible: true,
      joinedVia: true,
      state: "joined_not_finished",
      firstSignedInAt: null,
      lastSignedInAt: null,
    });
  });

  it("nothing recorded after recording started: no sign-in (also a merged-away or older account)", () => {
    expect(buildClientLaxAuctionsView(base)).toMatchObject({
      visible: true,
      joinedVia: false,
      state: "none",
      firstSignedInAt: null,
      lastSignedInAt: null,
    });
  });

  describe("hidden", () => {
    const recorded = { joinedAt: JOINED, firstSignedInAt: FIRST, lastSignedInAt: LAST };

    it("before the start date is set, even when a record exists", () => {
      expect(
        buildClientLaxAuctionsView({ ...base, ...recorded, recording: { started: false } }),
      ).toEqual({ visible: false });
    });

    it("when the start date could not be read", () => {
      expect(buildClientLaxAuctionsView({ ...base, ...recorded, recording: null })).toEqual({
        visible: false,
      });
    });

    it("for a viewer who cannot open Clients (any role without client.read)", () => {
      expect(buildClientLaxAuctionsView({ ...base, ...recorded, canView: false })).toEqual({
        visible: false,
      });
    });

    it("for a staff account, which LAX Auctions refuses", () => {
      expect(buildClientLaxAuctionsView({ ...base, ...recorded, isStaff: true })).toEqual({
        visible: false,
      });
    });
  });
});
