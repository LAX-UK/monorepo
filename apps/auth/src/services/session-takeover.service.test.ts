import { describe, expect, it, vi } from "vitest";
import {
  MAX_LINEAGE_PER_SESSION,
  type NewSession,
  type SessionSnapshot,
  SessionTakeoverService,
  type SessionTakeoverStore,
  planTakeover,
} from "./session-takeover.service.js";

const NOW = new Date("2026-11-11T12:00:00.000Z");
const fresh: NewSession = { id: "new", userId: "ann", createdAt: NOW };
const snapshot = (over: Partial<SessionSnapshot> & { id: string }): SessionSnapshot => ({
  userId: "ann",
  signedInAt: new Date("2026-11-01T09:00:00.000Z"),
  previousSids: [],
  ...over,
});

describe("planTakeover", () => {
  it("replaces the same person's records and keeps the original sign-in time", () => {
    const plan = planTakeover(fresh, [
      snapshot({ id: "a", signedInAt: new Date("2026-11-05T00:00:00.000Z") }),
      snapshot({ id: "b", signedInAt: new Date("2026-11-02T00:00:00.000Z") }),
    ]);
    expect(plan.sameSubject.map((s) => s.id)).toEqual(["a", "b"]);
    expect(plan.otherSubject).toEqual([]);
    expect(plan.signedInAt).toEqual(new Date("2026-11-02T00:00:00.000Z"));
  });

  it("ends another person's records and does not borrow their sign-in time", () => {
    const plan = planTakeover(fresh, [snapshot({ id: "x", userId: "ben" })]);
    expect(plan.sameSubject).toEqual([]);
    expect(plan.otherSubject.map((s) => s.id)).toEqual(["x"]);
    expect(plan.signedInAt).toEqual(NOW);
  });

  it("starts at the new record's own time when the browser had nothing", () => {
    expect(planTakeover(fresh, []).signedInAt).toEqual(NOW);
  });
});

function setup(prior: SessionSnapshot[], newSession: NewSession | null = fresh) {
  const store: SessionTakeoverStore = {
    findSession: vi.fn(async () => newSession),
    snapshot: vi.fn(async () => null),
    findLive: vi.fn(async () => prior),
    replace: vi.fn(async () => undefined),
  };
  const run = vi.fn(async () => undefined);
  const ended = { reserve: vi.fn(async () => ({ run })) };
  const cap = { enforce: vi.fn(async () => 0) };
  const service = new SessionTakeoverService(store, ended, cap, () => NOW);
  return { store, ended, run, cap, service };
}

const input = {
  newSessionId: "new",
  previousSessionId: "a",
  deviceHash: "hash",
  country: "GB",
};

describe("SessionTakeoverService", () => {
  it("asks for the record the cookie named and the same person's records by device, never the new one", async () => {
    const { store, service } = setup([]);
    await service.takeOver(input);
    expect(store.findLive).toHaveBeenCalledWith({
      userId: "ann",
      previousSessionId: "a",
      deviceHash: "hash",
      excludeId: "new",
      now: NOW,
    });
  });

  it("same person: replaces the old record, remembers it, and signs nobody out", async () => {
    const { store, ended, service } = setup([snapshot({ id: "a" })]);
    await service.takeOver(input);
    expect(store.replace).toHaveBeenCalledWith(
      expect.objectContaining({
        newSessionId: "new",
        userId: "ann",
        deviceHash: "hash",
        country: "GB",
        maxLineage: MAX_LINEAGE_PER_SESSION,
        sameSubject: [expect.objectContaining({ id: "a" })],
        otherSubject: [],
      }),
    );
    expect(ended.reserve).not.toHaveBeenCalled();
  });

  it("a record the sign-in library already deleted is replaced like any other of the same person", async () => {
    const rotated = snapshot({ id: "gone", previousSids: ["gone0"] });
    const { store, ended, service } = setup([]);
    await service.takeOver({ ...input, previousSessionId: null, rotatedFrom: rotated });
    expect(store.replace).toHaveBeenCalledWith(
      expect.objectContaining({ sameSubject: [rotated], otherSubject: [] }),
    );
    expect(ended.reserve).not.toHaveBeenCalled();
  });

  it("does not replace the same record twice when it was also found, nor the new record itself", async () => {
    const found = snapshot({ id: "a" });
    const { store, service } = setup([found]);
    await service.takeOver({ ...input, rotatedFrom: snapshot({ id: "a" }) });
    expect(store.replace).toHaveBeenLastCalledWith(
      expect.objectContaining({ sameSubject: [found] }),
    );

    await service.takeOver({ ...input, rotatedFrom: snapshot({ id: "new" }) });
    expect(store.replace).toHaveBeenLastCalledWith(
      expect.objectContaining({ sameSubject: [found] }),
    );
  });

  it("reads a record as it stands, for a change that is about to replace it", async () => {
    const { store, service } = setup([]);
    const record = snapshot({ id: "a", previousSids: ["a0"] });
    vi.mocked(store.snapshot).mockResolvedValueOnce(record);
    await expect(service.snapshotOf("a")).resolves.toBe(record);
    expect(store.snapshot).toHaveBeenCalledWith("a");
  });

  it("different person: ends their record and every earlier name of it", async () => {
    const { ended, run, service } = setup([
      snapshot({ id: "x", userId: "ben", previousSids: ["x0", "x-1"] }),
    ]);
    await service.takeOver(input);
    expect(ended.reserve).toHaveBeenCalledWith({
      userId: "ben",
      sessionIds: ["x", "x0", "x-1"],
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("makes the other person's sign-out durable before their record is deleted, and runs it after", async () => {
    const order: string[] = [];
    const { store, ended, run, service } = setup([snapshot({ id: "x", userId: "ben" })]);
    ended.reserve.mockImplementation(async () => {
      order.push("reserve");
      return { run };
    });
    vi.mocked(store.replace).mockImplementation(async () => void order.push("replace"));
    run.mockImplementation(async () => void order.push("run"));
    await service.takeOver(input);
    expect(order).toEqual(["reserve", "replace", "run"]);
  });

  it("holds the person to their cap once the new record stands, and never for a missing record", async () => {
    const order: string[] = [];
    const { store, cap, service } = setup([snapshot({ id: "a" })]);
    vi.mocked(store.replace).mockImplementation(async () => void order.push("replace"));
    cap.enforce.mockImplementation(async () => void order.push("cap") as never);
    await service.takeOver(input);
    expect(order).toEqual(["replace", "cap"]);
    expect(cap.enforce).toHaveBeenCalledWith({ userId: "ann", keepSessionId: "new" });

    const missing = setup([], null);
    await missing.service.takeOver(input);
    expect(missing.cap.enforce).not.toHaveBeenCalled();
  });

  it("keeps the sign-in and reports it when holding the person to their cap fails", async () => {
    const { store, ended, cap } = setup([]);
    const onCapFailed = vi.fn();
    const failure = new Error("deadlock detected");
    cap.enforce.mockRejectedValueOnce(failure);
    const service = new SessionTakeoverService(store, ended, cap, () => NOW, onCapFailed);

    await expect(service.takeOver(input)).resolves.toBeUndefined();

    expect(store.replace).toHaveBeenCalledOnce();
    expect(onCapFailed).toHaveBeenCalledWith(failure, "ann");
  });

  it("deletes nothing when the sign-out cannot be made durable", async () => {
    const { store, ended, service } = setup([snapshot({ id: "x", userId: "ben" })]);
    ended.reserve.mockRejectedValueOnce(new Error("outbox down"));
    await expect(service.takeOver(input)).rejects.toThrow("outbox down");
    expect(store.replace).not.toHaveBeenCalled();
  });

  it("leaves the reserved sign-out for the drain when the process stops after the delete", async () => {
    const { store, run, service } = setup([snapshot({ id: "x", userId: "ben" })]);
    vi.mocked(store.replace).mockRejectedValueOnce(new Error("stopped"));
    await expect(service.takeOver(input)).rejects.toThrow("stopped");
    expect(run).not.toHaveBeenCalled();
  });

  it("does nothing when the new record cannot be found", async () => {
    const { store, service } = setup([], null);
    await service.takeOver(input);
    expect(store.replace).not.toHaveBeenCalled();
  });

  it("allows at most 20 earlier names per record", () => {
    expect(MAX_LINEAGE_PER_SESSION).toBe(20);
  });
});
