import { LAX_AUCTIONS_UNAVAILABLE } from "@/lib/admin/dashboard/lax-auctions.slice";
import type { LaxAuctionsSlice } from "@/lib/admin/dashboard/lax-auctions.slice";
import { laxAuctionsStrip } from "@/lib/admin/dashboard/lax-auctions.vm";
import { describe, expect, it } from "vitest";

// Fri 26 Feb 2027, London: the week started Mon 22 Feb, recording began Mon 11 Jan.
const NOW = new Date("2027-02-26T11:00:00.000Z");

function ready(
  joined: { week: number; month: number },
  existing: { week: number; month: number },
): LaxAuctionsSlice {
  return {
    status: "ready",
    data: {
      recordingStarted: true,
      recordedFrom: "2027-01-11T00:00:00.000Z",
      weekStart: "2027-02-22",
      monthStart: "2027-02-01",
      joined,
      existing,
    },
  };
}

describe("laxAuctionsStrip", () => {
  it("shows nothing until recording has started", () => {
    expect(laxAuctionsStrip({ status: "not-started" }, NOW)).toBeNull();
  });

  it("names the week and the start date once, in the one date style", () => {
    const strip = laxAuctionsStrip(ready({ week: 4, month: 23 }, { week: 7, month: 31 }), NOW);
    expect(strip?.label).toBe("LAX Auctions");
    expect(strip?.period).toBe(
      "LAX Auctions this week, from Mon 22 Feb. Recorded from Mon 11 Jan.",
    );
  });

  it("gives each cell its week count, with the month as the hint", () => {
    const strip = laxAuctionsStrip(ready({ week: 4, month: 23 }, { week: 7, month: 31 }), NOW);
    expect(strip?.items.map((i) => [i.label, i.value, i.hint])).toEqual([
      ["Joined via LAX Auctions", "4", "23 this month"],
      ["Existing accounts, first sign-in", "7", "31 this month"],
    ]);
  });

  it("links each count to Clients with exactly the summary's week start", () => {
    const strip = laxAuctionsStrip(ready({ week: 4, month: 23 }, { week: 7, month: 31 }), NOW);
    expect(strip?.items.map((i) => i.href)).toEqual([
      "/admin/clients?laxAuctions=joined&createdFrom=2027-02-22",
      "/admin/clients?laxAuctions=existing&laxFirstFrom=2027-02-22",
    ]);
  });

  it("carries the summary's dates through unchanged, whatever the clock says", () => {
    const slice = ready({ week: 1, month: 1 }, { week: 1, month: 1 });
    if (slice.status !== "ready") throw new Error("fixture");
    // A week that starts in the previous month, and a BST change inside it.
    slice.data.weekStart = "2027-03-29";
    slice.data.monthStart = "2027-03-01";
    const strip = laxAuctionsStrip(slice, new Date("2027-03-31T10:00:00.000Z"));
    expect(strip?.items.map((i) => i.href)).toEqual([
      "/admin/clients?laxAuctions=joined&createdFrom=2027-03-29",
      "/admin/clients?laxAuctions=existing&laxFirstFrom=2027-03-29",
    ]);
    expect(strip?.period).toContain("from Mon 29 Mar.");
  });

  it("shows zero as 0 with its hint and no link", () => {
    const strip = laxAuctionsStrip(ready({ week: 0, month: 5 }, { week: 0, month: 0 }), NOW);
    expect(strip?.items.map((i) => [i.value, i.hint, i.href])).toEqual([
      ["0", "5 this month", undefined],
      ["0", "0 this month", undefined],
    ]);
  });

  it("links one cell and not the other when only one is zero", () => {
    const strip = laxAuctionsStrip(ready({ week: 3, month: 3 }, { week: 0, month: 2 }), NOW);
    expect(strip?.items[0]?.href).toBeDefined();
    expect(strip?.items[1]?.href).toBeUndefined();
  });

  it("formats large counts with separators", () => {
    const strip = laxAuctionsStrip(ready({ week: 1204, month: 3456 }, { week: 2, month: 3 }), NOW);
    expect(strip?.items[0]).toMatchObject({ value: "1,204", hint: "3,456 this month" });
  });

  it("shows the year only when the start date is not this year's", () => {
    const strip = laxAuctionsStrip(
      ready({ week: 1, month: 1 }, { week: 1, month: 1 }),
      new Date("2028-02-25T11:00:00.000Z"),
    );
    expect(strip?.period).toContain("from Mon 22 Feb 2027.");
    expect(strip?.period).toContain("Recorded from Mon 11 Jan 2027.");
  });

  it("reads the recording start as a London day", () => {
    const slice = ready({ week: 1, month: 1 }, { week: 1, month: 1 });
    if (slice.status !== "ready") throw new Error("fixture");
    slice.data.recordedFrom = "2027-06-30T23:30:00.000Z"; // 00:30 BST on 1 July
    const strip = laxAuctionsStrip(slice, new Date("2027-07-02T10:00:00.000Z"));
    expect(strip?.period).toContain("Recorded from Thu 1 Jul.");
  });

  it("shows a dash and 'Couldn't load' in each cell when the summary failed", () => {
    const strip = laxAuctionsStrip(LAX_AUCTIONS_UNAVAILABLE, NOW);
    expect(strip?.items.map((i) => [i.label, i.value, i.hint, i.href])).toEqual([
      ["Joined via LAX Auctions", null, "Couldn't load", undefined],
      ["Existing accounts, first sign-in", null, "Couldn't load", undefined],
    ]);
    expect(strip?.period).toBe("LAX Auctions this week.");
  });

  it("opens the Joined via LAX Auctions team view from its action", () => {
    for (const slice of [
      ready({ week: 1, month: 1 }, { week: 0, month: 0 }),
      LAX_AUCTIONS_UNAVAILABLE,
    ]) {
      expect(laxAuctionsStrip(slice, NOW)?.action).toEqual({
        label: "Open in Clients",
        href: "/admin/clients?laxAuctions=joined",
      });
    }
  });
});
