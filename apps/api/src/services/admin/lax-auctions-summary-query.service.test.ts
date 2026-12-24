import type { AdminUserMatchFilter } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { LaxAuctionsSummaryQueryService } from "./lax-auctions-summary-query.service.js";

const RECORDING_FROM = new Date("2027-01-11T09:00:00.000Z");

function service(now: string, recordingFrom: Date | null = RECORDING_FROM) {
  const count = vi.fn(async (filter: AdminUserMatchFilter) => {
    // A distinct number per question, so a mix-up between the four counts shows.
    const month = filter.createdFrom?.getUTCDate() === 1 || filter.laxFirstFrom?.getUTCDate() === 1;
    if (filter.laxAuctions === "joined") return month ? 23 : 4;
    return month ? 31 : 6;
  });
  return {
    count,
    service: new LaxAuctionsSummaryQueryService(recordingFrom, { count }, () => new Date(now)),
  };
}

describe("LaxAuctionsSummaryQueryService", () => {
  it("answers 'not started' and asks for nothing until recording is set", async () => {
    const { count, service: unset } = service("2027-02-24T12:00:00Z", null);
    expect(await unset.getSummary()).toEqual({ recordingStarted: false });
    expect(count).not.toHaveBeenCalled();
  });

  it("answers 'not started' before the start date arrives", async () => {
    const { count, service: early } = service("2027-01-11T08:59:00Z");
    expect(await early.getSummary()).toEqual({ recordingStarted: false });
    expect(count).not.toHaveBeenCalled();
  });

  it("returns the four counts, the London period starts and the start date", async () => {
    const { service: summary } = service("2027-02-24T19:12:00Z");
    expect(await summary.getSummary()).toEqual({
      recordingStarted: true,
      recordedFrom: "2027-01-11T09:00:00.000Z",
      weekStart: "2027-02-22T00:00:00.000Z",
      monthStart: "2027-02-01T00:00:00.000Z",
      joined: { week: 4, month: 23 },
      existing: { week: 6, month: 31 },
    });
  });

  it("counts through the list's own filters, so a count equals the rows its link opens", async () => {
    const { count, service: summary } = service("2027-02-24T19:12:00Z");
    await summary.getSummary();

    const weekStart = new Date("2027-02-22T00:00:00.000Z");
    const monthStart = new Date("2027-02-01T00:00:00.000Z");
    expect(count).toHaveBeenCalledTimes(4);
    expect(count).toHaveBeenCalledWith({ laxAuctions: "joined", createdFrom: weekStart });
    expect(count).toHaveBeenCalledWith({ laxAuctions: "joined", createdFrom: monthStart });
    expect(count).toHaveBeenCalledWith({ laxAuctions: "existing", laxFirstFrom: weekStart });
    expect(count).toHaveBeenCalledWith({ laxAuctions: "existing", laxFirstFrom: monthStart });
  });

  it("starts the week and month in London time during BST", async () => {
    // Tue 13 Jul 2027 00:30 BST is still Mon 12 Jul in UTC; the week began Mon 12 Jul 00:00 BST.
    const { service: summary } = service("2027-07-12T23:30:00Z");
    expect(await summary.getSummary()).toMatchObject({
      weekStart: "2027-07-11T23:00:00.000Z",
      monthStart: "2027-06-30T23:00:00.000Z",
    });
  });

  it("moves to the new week at London midnight, not UTC midnight", async () => {
    // Sun 28 Feb 2027 23:59 GMT, then Mon 1 Mar 00:00 GMT.
    const before = service("2027-02-28T23:59:00Z").service;
    const after = service("2027-03-01T00:00:00Z").service;
    expect(await before.getSummary()).toMatchObject({ weekStart: "2027-02-22T00:00:00.000Z" });
    expect(await after.getSummary()).toMatchObject({
      weekStart: "2027-03-01T00:00:00.000Z",
      monthStart: "2027-03-01T00:00:00.000Z",
    });
  });
});
