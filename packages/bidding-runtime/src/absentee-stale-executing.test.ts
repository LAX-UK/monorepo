import { describe, expect, it, vi } from "vitest";
import { AbsenteeBidService } from "./absentee-bid.service.js";

const ROW_ID = "00000000-0000-4000-8000-000000000001";
const LOT_ID = "00000000-0000-4000-8000-000000000002";

function build(opts: { lot: { status: string; endTime: Date } | null; released?: boolean }) {
  const repo = {
    expireStaleExecutingLeases: vi.fn(),
    listStaleExecuting: vi.fn(async () => [{ id: ROW_ID, lotId: LOT_ID, status: "executing" }]),
    listScheduledForLot: vi.fn(async () => []),
    returnToScheduled: vi.fn(async () => opts.released ?? true),
    markLost: vi.fn(),
    markExecuted: vi.fn(),
  };
  const svc = new AbsenteeBidService(
    repo as never,
    {} as never,
    { findById: vi.fn(async () => opts.lot) } as never,
    {} as never,
    { findByInternalPlacementKey: vi.fn(async () => null) } as never,
    null,
    {} as never,
  );
  return { repo, svc };
}

const IN_AN_HOUR = new Date(Date.now() + 3_600_000);
const AN_HOUR_AGO = new Date(Date.now() - 3_600_000);

describe("a maximum claimed but never bid (stale executing)", () => {
  it("goes back to scheduled while its lot is open and has not ended", async () => {
    const { repo, svc } = build({ lot: { status: "active", endTime: IN_AN_HOUR } });

    await svc.expireStaleExecutingLeases();

    expect(repo.returnToScheduled).toHaveBeenCalledWith(ROW_ID);
    expect(repo.markLost).not.toHaveBeenCalled();
  });

  it("is lost when its lot has ended, closed or is gone", async () => {
    for (const lot of [
      { status: "active", endTime: AN_HOUR_AGO },
      { status: "ended", endTime: IN_AN_HOUR },
      null,
    ]) {
      const { repo, svc } = build({ lot });
      await svc.expireStaleExecutingLeases();
      expect(repo.returnToScheduled).not.toHaveBeenCalled();
      expect(repo.markLost).toHaveBeenCalledWith(ROW_ID, "executing_lease_expired");
    }
  });

  it("is lost when it cannot return because the account already holds a scheduled maximum", async () => {
    const { repo, svc } = build({
      lot: { status: "active", endTime: IN_AN_HOUR },
      released: false,
    });

    await svc.expireStaleExecutingLeases();

    expect(repo.markLost).toHaveBeenCalledWith(ROW_ID, "executing_lease_expired");
  });
});
