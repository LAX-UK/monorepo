import { describe, expect, it, vi } from "vitest";
import {
  LAX_AUCTIONS_USE_EVENT_TYPES,
  LAX_AUCTIONS_USE_PROJECTOR,
  type LaxAuctionsUseProjectorPorts,
  applyLaxAuctionsUseEvent,
  processLaxAuctionsUse,
} from "./lax-auctions-use.js";
import type { ProjectorRunContext } from "./lib/projector.types.js";

const FROM = new Date("2027-01-11T00:00:00Z");

function ports(recordingFrom: Date | null = FROM) {
  const use = {
    recordSignIn: vi.fn(),
    recordJoined: vi.fn(),
    find: vi.fn(),
    foldMerged: vi.fn(),
    deleteForSubject: vi.fn(),
  };
  const accountCreatedAt = vi.fn().mockResolvedValue(new Map<string, Date>());
  const built: LaxAuctionsUseProjectorPorts = { use, accountCreatedAt, recordingFrom };
  return { built, use, accountCreatedAt };
}

const joined = (joinedAt: string) => ({
  eventType: "user.lax_auctions_joined",
  payload: { schemaVersion: 1, subjectId: "u1", joinedAt },
});

const merged = {
  eventType: "user.identity_merged",
  payload: {
    schemaVersion: 1,
    subjectId: "keep",
    retiredSubjectId: "retire",
    mergedAt: "2027-02-01T10:00:00Z",
  },
};

const KEEP_CREATED = new Date("2027-01-05T00:00:00Z");
const RETIRE_CREATED = new Date("2027-01-02T00:00:00Z");

describe("lax auctions use projector", () => {
  it("listens for joined, merged and deleted, and nothing else", () => {
    expect([...LAX_AUCTIONS_USE_EVENT_TYPES]).toEqual([
      "user.lax_auctions_joined",
      "user.identity_merged",
      "user.identity_deleted",
    ]);
  });

  describe("joined", () => {
    it("records the time for an account created after recording started", async () => {
      const p = ports();
      await applyLaxAuctionsUseEvent(p.built, joined("2027-01-12T09:00:00Z"));
      expect(p.use.recordJoined).toHaveBeenCalledWith("u1", new Date("2027-01-12T09:00:00Z"));
    });

    it("records an account created exactly at the start", async () => {
      const p = ports();
      await applyLaxAuctionsUseEvent(p.built, joined("2027-01-11T00:00:00Z"));
      expect(p.use.recordJoined).toHaveBeenCalledOnce();
    });

    it("skips an account created before the start", async () => {
      const p = ports();
      await applyLaxAuctionsUseEvent(p.built, joined("2027-01-10T23:59:59Z"));
      expect(p.use.recordJoined).not.toHaveBeenCalled();
    });

    it("records nothing while recording has not started", async () => {
      const p = ports(null);
      await applyLaxAuctionsUseEvent(p.built, joined("2030-01-01T00:00:00Z"));
      expect(p.use.recordJoined).not.toHaveBeenCalled();
    });

    it("refuses a payload that is not a joined event", async () => {
      await expect(
        applyLaxAuctionsUseEvent(ports().built, {
          eventType: "user.lax_auctions_joined",
          payload: { subjectId: "u1" },
        }),
      ).rejects.toThrow();
    });
  });

  describe("merge", () => {
    it("folds with both accounts' creation times, even before recording started", async () => {
      const p = ports(null);
      p.accountCreatedAt.mockResolvedValue(
        new Map([
          ["keep", KEEP_CREATED],
          ["retire", RETIRE_CREATED],
        ]),
      );
      await applyLaxAuctionsUseEvent(p.built, merged);
      expect(p.accountCreatedAt).toHaveBeenCalledWith(["keep", "retire"]);
      expect(p.use.foldMerged).toHaveBeenCalledWith(
        { subjectId: "keep", accountCreatedAt: KEEP_CREATED },
        { subjectId: "retire", accountCreatedAt: RETIRE_CREATED },
      );
    });

    it.each([["keep"], ["retire"]])(
      "fails, guessing nothing, when the directory has no creation time for %s",
      async (missing) => {
        const p = ports();
        const times = new Map([
          ["keep", KEEP_CREATED],
          ["retire", RETIRE_CREATED],
        ]);
        times.delete(missing);
        p.accountCreatedAt.mockResolvedValue(times);
        await expect(applyLaxAuctionsUseEvent(p.built, merged)).rejects.toThrow(
          "lax_auctions_use_merge_account_created_at_missing",
        );
        expect(p.use.foldMerged).not.toHaveBeenCalled();
      },
    );

    it("refuses a merge of an account into itself", async () => {
      await expect(
        applyLaxAuctionsUseEvent(ports().built, {
          eventType: "user.identity_merged",
          payload: { ...merged.payload, retiredSubjectId: "keep" },
        }),
      ).rejects.toThrow("identity_merge_subjects_must_differ");
    });
  });

  describe("deleted", () => {
    it("removes the person's record, even before recording started", async () => {
      const p = ports(null);
      await applyLaxAuctionsUseEvent(p.built, {
        eventType: "user.identity_deleted",
        payload: { schemaVersion: 1, subjectId: "u1", deletedAt: "2027-03-01T00:00:00Z" },
      });
      expect(p.use.deleteForSubject).toHaveBeenCalledWith("u1");
    });
  });
});

describe("processLaxAuctionsUse", () => {
  const row = (id: number, eventType: string, payload: unknown) => ({
    id,
    eventType,
    payload,
    aggregateType: "user",
    aggregateId: "u1",
    schemaVersion: 1,
    occurredAt: new Date("2027-01-12T09:00:00Z"),
  });
  const joinedRow = (id: number, joinedAt: string) =>
    row(id, "user.lax_auctions_joined", { schemaVersion: 1, subjectId: `u${id}`, joinedAt });

  function context(rows: unknown[], outcome: { action: "retry" | "skip" } = { action: "retry" }) {
    const use = { recordJoined: vi.fn(), foldMerged: vi.fn(), deleteForSubject: vi.fn() };
    const projectorStateRepo = {
      ensureCursor: vi.fn(),
      getCursor: vi.fn().mockResolvedValue(10),
      advanceCursor: vi.fn(),
    };
    const projectorFailureRecorder = { record: vi.fn().mockResolvedValue(outcome) };
    const ctx = {
      projectorStateRepo,
      projectorFailureRecorder,
      domainEventReader: { listAfterCursor: vi.fn().mockResolvedValue(rows) },
      transactionRunner: { runInTransaction: (fn: (tx: unknown) => unknown) => fn({}) },
      laxAuctionsUseIn: () => use,
      env: { LAX_AUCTIONS_RECORDING_FROM: "2027-01-11T00:00:00Z" },
      log: {},
    } as unknown as ProjectorRunContext;
    return { ctx, use, projectorStateRepo, projectorFailureRecorder };
  }

  it("moves the cursor past events it applied and events it skipped", async () => {
    const c = context([
      joinedRow(11, "2027-01-12T09:00:00Z"),
      joinedRow(12, "2026-12-01T09:00:00Z"),
    ]);
    await processLaxAuctionsUse(c.ctx);
    expect(c.use.recordJoined).toHaveBeenCalledTimes(1);
    expect(c.projectorStateRepo.advanceCursor).toHaveBeenCalledWith(LAX_AUCTIONS_USE_PROJECTOR, 12);
  });

  it("stops at a failing event, records it, and keeps the cursor before it", async () => {
    const c = context([
      joinedRow(11, "2027-01-12T09:00:00Z"),
      row(12, "user.lax_auctions_joined", { subjectId: "u12" }),
      joinedRow(13, "2027-01-12T10:00:00Z"),
    ]);
    await processLaxAuctionsUse(c.ctx);
    expect(c.projectorFailureRecorder.record).toHaveBeenCalledWith(
      expect.objectContaining({ projectorName: LAX_AUCTIONS_USE_PROJECTOR, eventId: 12 }),
    );
    expect(c.use.recordJoined).toHaveBeenCalledTimes(1);
    expect(c.projectorStateRepo.advanceCursor).toHaveBeenCalledWith(LAX_AUCTIONS_USE_PROJECTOR, 11);
  });

  it("moves past a poison event the failure recorder says to skip", async () => {
    const c = context(
      [
        row(12, "user.lax_auctions_joined", { subjectId: "u12" }),
        joinedRow(13, "2027-01-12T10:00:00Z"),
      ],
      { action: "skip" },
    );
    await processLaxAuctionsUse(c.ctx);
    expect(c.projectorStateRepo.advanceCursor).toHaveBeenCalledWith(LAX_AUCTIONS_USE_PROJECTOR, 13);
  });
});
