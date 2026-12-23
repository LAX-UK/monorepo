import { describe, expect, it, vi } from "vitest";
import {
  LAX_AUCTIONS_USE_EVENT_TYPES,
  LAX_AUCTIONS_USE_PROJECTOR,
  LaxAuctionsUseNotReady,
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
  const accounts = {
    read: vi
      .fn()
      .mockResolvedValue({ createdAt: new Map<string, Date>(), directoryReachedEvent: true }),
  };
  const built: LaxAuctionsUseProjectorPorts = { use, accounts, recordingFrom };
  return { built, use, accounts };
}

const event = (id: number, eventType: string, payload: unknown) => ({ id, eventType, payload });

const joined = (joinedAt: string) =>
  event(1, "user.lax_auctions_joined", { schemaVersion: 1, subjectId: "u1", joinedAt });

const mergedPayload = {
  schemaVersion: 1,
  subjectId: "keep",
  retiredSubjectId: "retire",
  mergedAt: "2027-02-01T10:00:00Z",
};
const merged = event(9, "user.identity_merged", mergedPayload);

const KEEP_CREATED = new Date("2027-01-05T00:00:00Z");
const RETIRE_CREATED = new Date("2027-01-02T00:00:00Z");

/** Runs the merge the way the repository does: it calls back for the times once the rows are locked. */
async function runMerge(p: ReturnType<typeof ports>) {
  await applyLaxAuctionsUseEvent(p.built, merged);
  const call = p.use.foldMerged.mock.calls[0]?.[0];
  expect(call).toMatchObject({ survivingSubjectId: "keep", retiredSubjectId: "retire" });
  return call.resolveCreatedAt() as Promise<unknown>;
}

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
        applyLaxAuctionsUseEvent(
          ports().built,
          event(1, "user.lax_auctions_joined", { subjectId: "u1" }),
        ),
      ).rejects.toThrow();
    });
  });

  describe("merge", () => {
    it("asks for both creation times only when the repository calls back, even before recording started", async () => {
      const p = ports(null);
      p.accounts.read.mockResolvedValue({
        createdAt: new Map([
          ["keep", KEEP_CREATED],
          ["retire", RETIRE_CREATED],
        ]),
        directoryReachedEvent: true,
      });
      await applyLaxAuctionsUseEvent(p.built, merged);
      expect(p.accounts.read).not.toHaveBeenCalled();
      const call = p.use.foldMerged.mock.calls[0]?.[0];
      expect(await call.resolveCreatedAt()).toEqual({
        surviving: KEEP_CREATED,
        retired: RETIRE_CREATED,
      });
      expect(p.accounts.read).toHaveBeenCalledWith(["keep", "retire"], 9);
    });

    it.each([["keep"], ["retire"]])(
      "drops the retired record, guessing nothing, when %s was erased and the directory has caught up",
      async (missing) => {
        const p = ports();
        const times = new Map([
          ["keep", KEEP_CREATED],
          ["retire", RETIRE_CREATED],
        ]);
        times.delete(missing);
        p.accounts.read.mockResolvedValue({ createdAt: times, directoryReachedEvent: true });
        expect(await runMerge(p)).toBeNull();
      },
    );

    it("tries again later when the directory has not caught up", async () => {
      const p = ports();
      p.accounts.read.mockResolvedValue({
        createdAt: new Map([["keep", KEEP_CREATED]]),
        directoryReachedEvent: false,
      });
      await expect(runMerge(p)).rejects.toBeInstanceOf(LaxAuctionsUseNotReady);
    });

    it("refuses a merge of an account into itself", async () => {
      await expect(
        applyLaxAuctionsUseEvent(
          ports().built,
          event(9, "user.identity_merged", { ...mergedPayload, retiredSubjectId: "keep" }),
        ),
      ).rejects.toThrow("identity_merge_subjects_must_differ");
    });
  });

  describe("deleted", () => {
    it("removes the person's record, even before recording started", async () => {
      const p = ports(null);
      await applyLaxAuctionsUseEvent(
        p.built,
        event(3, "user.identity_deleted", {
          schemaVersion: 1,
          subjectId: "u1",
          deletedAt: "2027-03-01T00:00:00Z",
        }),
      );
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
      laxAuctionsUseIn: () => ({ use, accounts: { read: vi.fn() } }),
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

  it("waits behind a stuck directory for many ticks without recording a failure or skipping", async () => {
    const mergeRow = row(12, "user.identity_merged", {
      schemaVersion: 1,
      subjectId: "keep",
      retiredSubjectId: "retire",
      mergedAt: "2027-02-01T10:00:00Z",
    });
    const c = context([
      joinedRow(11, "2027-01-12T09:00:00Z"),
      mergeRow,
      joinedRow(13, "2027-01-12T10:00:00Z"),
    ]);
    const use = {
      recordJoined: vi.fn(),
      deleteForSubject: vi.fn(),
      // Like the repository: calls back for the times once the retired record is found.
      foldMerged: vi.fn((merge: { resolveCreatedAt: () => Promise<unknown> }) =>
        merge.resolveCreatedAt(),
      ),
    };
    const stuck = {
      read: vi.fn().mockResolvedValue({ createdAt: new Map(), directoryReachedEvent: false }),
    };
    (c.ctx as { laxAuctionsUseIn: unknown }).laxAuctionsUseIn = () => ({ use, accounts: stuck });
    (c.ctx as unknown as { log: unknown }).log = { debug: vi.fn() };

    for (let tick = 0; tick < 8; tick++) await processLaxAuctionsUse(c.ctx);

    expect(c.projectorFailureRecorder.record).not.toHaveBeenCalled();
    expect(use.foldMerged).toHaveBeenCalledTimes(8);
    // The event before it was applied once and the cursor stopped just short of the merge.
    expect(c.projectorStateRepo.advanceCursor).toHaveBeenCalledWith(LAX_AUCTIONS_USE_PROJECTOR, 11);
    for (const call of c.projectorStateRepo.advanceCursor.mock.calls) {
      expect(call[1]).toBeLessThan(12);
    }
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
