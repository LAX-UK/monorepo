import { instantToWallClock } from "@auction/datetime";
import type { AdminUserMatchFilter } from "@auction/persistence/interfaces";
import { adminUserListQuerySchema } from "@auction/validators";
import { describe, expect, it, vi } from "vitest";
import { mapAdminUserListQuery } from "../../lib/admin-user-list-query.js";
import { mapExportClientsFilters } from "../../lib/map-export-clients-filters.js";
import { LaxAuctionsSummaryQueryService } from "./lax-auctions-summary-query.service.js";

const londonDay = (d: Date) => instantToWallClock(d, "Europe/London").day;
const RECORDING_FROM = new Date("2027-01-11T09:00:00.000Z");

function service(now: string, recordingFrom: Date | null = RECORDING_FROM) {
  const count = vi.fn(async (filter: AdminUserMatchFilter) => {
    // A distinct number per question, so a mix-up between the four counts shows.
    const from = filter.createdFrom ?? filter.laxFirstFrom;
    const month = from !== undefined && londonDay(from).endsWith("-01");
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

  it("the light read answers from config without counting", () => {
    const { count, service: unset } = service("2027-02-24T12:00:00Z", null);
    expect(unset.getRecording()).toEqual({ recordingStarted: false });
    expect(service("2027-01-11T08:59:00Z").service.getRecording()).toEqual({
      recordingStarted: false,
    });
    const started = service("2027-02-24T12:00:00Z");
    expect(started.service.getRecording()).toEqual({
      recordingStarted: true,
      recordedFrom: "2027-01-11T09:00:00.000Z",
    });
    expect(count).not.toHaveBeenCalled();
    expect(started.count).not.toHaveBeenCalled();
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
      weekStart: "2027-02-22",
      monthStart: "2027-02-01",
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
    expect(count).toHaveBeenCalledWith({
      role: "client",
      laxAuctions: "joined",
      createdFrom: weekStart,
    });
    expect(count).toHaveBeenCalledWith({
      role: "client",
      laxAuctions: "joined",
      createdFrom: monthStart,
    });
    expect(count).toHaveBeenCalledWith({
      role: "client",
      laxAuctions: "existing",
      laxFirstFrom: weekStart,
    });
    expect(count).toHaveBeenCalledWith({
      role: "client",
      laxAuctions: "existing",
      laxFirstFrom: monthStart,
    });
  });

  it("starts the week and month on the London calendar date during BST", async () => {
    // Tue 13 Jul 2027 00:30 BST is still Mon 12 Jul in UTC; the week began Mon 12 Jul in London.
    const { service: summary } = service("2027-07-12T23:30:00Z");
    expect(await summary.getSummary()).toMatchObject({
      weekStart: "2027-07-12",
      monthStart: "2027-07-01",
    });
  });

  it("moves to the new week at London midnight, not UTC midnight", async () => {
    // Sun 28 Feb 2027 23:59 GMT, then Mon 1 Mar 00:00 GMT.
    const before = service("2027-02-28T23:59:00Z").service;
    const after = service("2027-03-01T00:00:00Z").service;
    expect(await before.getSummary()).toMatchObject({ weekStart: "2027-02-22" });
    expect(await after.getSummary()).toMatchObject({
      weekStart: "2027-03-01",
      monthStart: "2027-03-01",
    });
  });

  // Decision 9: a count equals the rows its link opens. The link carries the returned dates in the
  // list's query; the count must filter exactly as the list does for that query.
  describe.each([
    // A first sign-in Mon 12 Jul 2027 00:30 BST is Sun 11 Jul 23:30 UTC: the BST case that broke.
    ["BST", "2027-07-14T10:00:00Z", "2027-07-12", "2027-07-01"],
    ["GMT", "2027-02-24T19:12:00Z", "2027-02-22", "2027-02-01"],
  ])("%s: the count filter equals the list's filter for the link", (_zone, now, week, month) => {
    it.each([
      ["joined", "week", "createdFrom", week],
      ["joined", "month", "createdFrom", month],
      ["existing", "week", "laxFirstFrom", week],
      ["existing", "month", "laxFirstFrom", month],
    ] as const)("%s, this %s", async (laxAuctions, period, field, date) => {
      const { count, service: summary } = service(now);
      const result = await summary.getSummary();
      if (!result.recordingStarted) throw new Error("recording not started");
      expect(result[period === "week" ? "weekStart" : "monthStart"]).toBe(date);

      // The link's query, built from the returned date only.
      const listFilter = mapAdminUserListQuery(
        adminUserListQuerySchema.parse({ role: "client", laxAuctions, [field]: date }),
      );
      const counted = count.mock.calls
        .map(([f]) => f)
        .find(
          (f) =>
            f.laxAuctions === laxAuctions && f[field]?.getTime() === listFilter[field]?.getTime(),
        );
      expect(counted).toEqual({ role: "client", laxAuctions, [field]: listFilter[field] });
    });
  });

  describe("exact instants at London midnight", () => {
    const countedFrom = async (now: string) => {
      const { count, service: summary } = service(now);
      await summary.getSummary();
      return count.mock.calls.map(([f]) => f);
    };

    it("BST: Monday 00:30 counts from Sunday 23:00Z, month from 30 Jun 23:00Z", async () => {
      // Mon 12 Jul 2027 00:30 BST.
      const filters = await countedFrom("2027-07-11T23:30:00Z");
      const starts = filters.map((f) => (f.createdFrom ?? f.laxFirstFrom)?.toISOString()).sort();
      expect(starts).toEqual([
        "2027-06-30T23:00:00.000Z",
        "2027-06-30T23:00:00.000Z",
        "2027-07-11T23:00:00.000Z",
        "2027-07-11T23:00:00.000Z",
      ]);
    });

    it("GMT: counts from 00:00Z", async () => {
      const filters = await countedFrom("2027-02-24T19:12:00Z");
      const starts = filters.map((f) => (f.createdFrom ?? f.laxFirstFrom)?.toISOString()).sort();
      expect(starts).toEqual([
        "2027-02-01T00:00:00.000Z",
        "2027-02-01T00:00:00.000Z",
        "2027-02-22T00:00:00.000Z",
        "2027-02-22T00:00:00.000Z",
      ]);
    });

    it("the week after the March clock change starts at 23:00Z the evening before", async () => {
      // Mon 29 Mar 2027 00:30 BST.
      const filters = await countedFrom("2027-03-28T23:30:00Z");
      const starts = new Set(filters.map((f) => (f.createdFrom ?? f.laxFirstFrom)?.toISOString()));
      expect(starts).toEqual(new Set(["2027-03-28T23:00:00.000Z", "2027-03-01T00:00:00.000Z"]));
    });

    it("the week after the October clock change starts at 00:00Z", async () => {
      // Mon 1 Nov 2027 00:30 GMT.
      const filters = await countedFrom("2027-11-01T00:30:00Z");
      const starts = new Set(filters.map((f) => (f.createdFrom ?? f.laxFirstFrom)?.toISOString()));
      expect(starts).toEqual(new Set(["2027-11-01T00:00:00.000Z"]));
    });

    it("the list mapper and the export mapper read a date to the same instants as the count", async () => {
      for (const now of ["2027-07-11T23:30:00Z", "2027-02-24T19:12:00Z", "2027-03-28T23:30:00Z"]) {
        const { service: summary, count } = service(now);
        const result = await summary.getSummary();
        if (!result.recordingStarted) throw new Error("recording not started");
        for (const date of [result.weekStart, result.monthStart]) {
          const list = mapAdminUserListQuery(
            adminUserListQuerySchema.parse({ role: "client", createdFrom: date, createdTo: date }),
          );
          const exported = mapExportClientsFilters(
            { createdFrom: date, createdTo: date },
            { limit: 10, offset: 0 },
          );
          expect(exported.createdFrom).toEqual(list.createdFrom);
          expect(exported.createdToExclusive).toEqual(list.createdToExclusive);
          const counted = count.mock.calls.map(([f]) => f.createdFrom?.getTime());
          expect(counted).toContain(list.createdFrom?.getTime());
        }
      }
    });
  });
});
