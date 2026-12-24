import { describe, expect, it } from "vitest";
import {
  LAX_AUCTIONS_RANGE_PRESETS,
  laxAuctionsForViewer,
  laxFirstCell,
  laxFirstRangeLabel,
  laxPhoneLines,
  recordedFromLabel,
} from "./lax-auctions-clients";

const NOW = new Date("2027-02-26T12:00:00Z");

describe("laxFirstRangeLabel", () => {
  it("reads a range in one month as '22–28 Feb'", () => {
    expect(laxFirstRangeLabel("2027-02-22", "2027-02-28", NOW)).toBe("22–28 Feb");
  });
  it("names both months when the range crosses one", () => {
    expect(laxFirstRangeLabel("2027-02-28", "2027-03-03", NOW)).toBe("28 Feb–3 Mar");
  });
  it("reads one day, and open ends", () => {
    expect(laxFirstRangeLabel("2027-02-24", "2027-02-24", NOW)).toBe("24 Feb");
    expect(laxFirstRangeLabel("2027-02-22", undefined, NOW)).toBe("from 22 Feb");
    expect(laxFirstRangeLabel(undefined, "2027-02-28", NOW)).toBe("until 28 Feb");
  });
  it("adds the year only when it is not this one", () => {
    expect(laxFirstRangeLabel("2026-12-28", "2027-01-03", NOW)).toBe("28 Dec 2026–3 Jan 2027");
    expect(laxFirstRangeLabel("2026-02-22", "2026-02-28", NOW)).toBe("22–28 Feb 2026");
  });
});

describe("range presets", () => {
  const preset = (id: string) => LAX_AUCTIONS_RANGE_PRESETS.find((p) => p.id === id);

  it("keeps the kit's presets and adds this week and this month", () => {
    expect(LAX_AUCTIONS_RANGE_PRESETS.map((p) => p.label)).toEqual([
      "Today",
      "Last 7 days",
      "Last 30 days",
      "This week",
      "This month",
    ]);
  });
  it("starts the week on Monday and the month on the 1st, to today", () => {
    // Fri 26 Feb 2027
    expect(preset("this-week")?.range("2027-02-26")).toEqual({
      from: "2027-02-22",
      to: "2027-02-26",
    });
    expect(preset("this-month")?.range("2027-02-26")).toEqual({
      from: "2027-02-01",
      to: "2027-02-26",
    });
  });
  it("reads the London calendar either side of the clocks changing", () => {
    // Sun 28 Mar 2027 (clocks go forward): the week began Mon 22 Mar.
    expect(preset("this-week")?.range("2027-03-28")).toEqual({
      from: "2027-03-22",
      to: "2027-03-28",
    });
    // Mon 25 Oct 2027, the day after they go back.
    expect(preset("this-week")?.range("2027-10-25")).toEqual({
      from: "2027-10-25",
      to: "2027-10-25",
    });
  });
});

describe("the first sign-in cell and phone lines", () => {
  const first = "2027-02-24T09:30:00.000Z";
  const joined = "2027-02-25T21:06:00.000Z";

  it("shows the date, with the joined fact under it when the account joined there", () => {
    expect(laxFirstCell({ joinedAt: joined, firstSignedInAt: first })).toEqual({
      kind: "date",
      at: first,
      joinedVia: true,
    });
    expect(laxFirstCell({ joinedAt: null, firstSignedInAt: first })).toEqual({
      kind: "date",
      at: first,
      joinedVia: false,
    });
  });
  it("says 'not yet' for joined but not finished, and nothing for no record", () => {
    expect(laxFirstCell({ joinedAt: joined, firstSignedInAt: null })).toEqual({
      kind: "not-yet",
      joinedVia: true,
    });
    expect(laxFirstCell({ joinedAt: null, firstSignedInAt: null })).toEqual({ kind: "none" });
  });
  it("gives phones the first sign-in line and whether the account joined there", () => {
    expect(laxPhoneLines({ joinedAt: joined, firstSignedInAt: first })).toEqual({
      first: { kind: "date", at: first },
      joinedVia: true,
    });
    expect(laxPhoneLines({ joinedAt: null, firstSignedInAt: first })).toEqual({
      first: { kind: "date", at: first },
      joinedVia: false,
    });
    expect(laxPhoneLines({ joinedAt: joined, firstSignedInAt: null })).toEqual({
      first: { kind: "not-yet" },
      joinedVia: true,
    });
  });
  it("leaves the line out with no record", () => {
    expect(laxPhoneLines({ joinedAt: null, firstSignedInAt: null })).toBeNull();
  });
});

describe("who sees LAX Auctions on Clients", () => {
  const recording = { recordedFrom: "2027-01-11T00:00:00.000Z" };
  it("shows it to someone who can open Clients, once recording has started", () => {
    expect(laxAuctionsForViewer({ canOpenClients: true, recording })).toEqual(recording);
  });
  it("hides it before recording starts", () => {
    expect(laxAuctionsForViewer({ canOpenClients: true, recording: null })).toBeNull();
  });
  it("hides it from a role that cannot open Clients", () => {
    expect(laxAuctionsForViewer({ canOpenClients: false, recording })).toBeNull();
  });
});

describe("recordedFromLabel", () => {
  it("is the one date style, 'Mon 11 Jan'", () => {
    expect(recordedFromLabel("2027-01-11T00:00:00.000Z", NOW)).toBe("Mon 11 Jan");
  });
});
