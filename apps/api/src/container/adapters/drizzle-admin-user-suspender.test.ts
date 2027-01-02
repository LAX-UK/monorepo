import { beforeEach, describe, expect, it, vi } from "vitest";

const writeBidUserProfile = vi.fn();
vi.mock("@auction/persistence/bid-user-profile-sync", () => ({
  writeBidUserProfile: (...args: unknown[]) => writeBidUserProfile(...args),
}));

import { DrizzleAdminUserSuspender } from "./drizzle-admin-user-suspender.js";

const ACTOR = "admin-1";
const REASON = "Repeated chargebacks and a failed identity check.";

type EventRow = {
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  producer: string;
  payload: Record<string, unknown>;
  actorUserId: string;
};

function fakeDb(options: { failOnWriteFor?: string } = {}) {
  const log: string[] = [];
  const committedEvents: EventRow[] = [];
  const tx = {
    select: () => ({ from: () => ({ where: () => ({}) }) }),
    update: () => ({
      set: () => ({
        where: () => Object.assign(Promise.resolve([]), { returning: async () => [] }),
      }),
    }),
    insert: () => ({
      values: (rows: EventRow[]) => {
        log.push("tx:events");
        committedEvents.push(...rows);
        return Object.assign(Promise.resolve(), {
          returning: async () =>
            rows.map((row, index) => ({ id: index + 1, userId: row.aggregateId })),
        });
      },
    }),
  };
  const recorded: unknown[] = [];
  const db = {
    select: () => ({
      from: () => ({
        where: async () => [
          { subjectId: "u1", email: "one@example.com", name: "One" },
          { subjectId: "u2", email: "two@example.com", name: "Two" },
        ],
      }),
    }),
    update: () => ({
      set: (values: unknown) => ({
        where: async () => {
          recorded.push(values);
        },
      }),
    }),
    transaction: async <T>(callback: (t: typeof tx) => Promise<T>) => {
      log.push("tx:begin");
      const staged = committedEvents.length;
      try {
        const result = await callback(tx);
        log.push("tx:commit");
        return result;
      } catch (error) {
        committedEvents.length = staged;
        log.push("tx:rollback");
        throw error;
      }
    },
  };
  writeBidUserProfile.mockImplementation(async (_tx: unknown, userId: string) => {
    if (userId === options.failOnWriteFor) throw new Error("write failed");
    log.push(`write:${userId}`);
  });
  const sessions = {
    revokeAllForUser: vi.fn(async (userId: string) => {
      log.push(`sign-out:${userId}`);
      return 2;
    }),
  };
  return { db, log, committedEvents, recorded, sessions };
}

describe("DrizzleAdminUserSuspender", () => {
  beforeEach(() => {
    writeBidUserProfile.mockReset();
  });

  it("suspends every account and records one audit event each, with actor and reason, in one transaction", async () => {
    const { db, log, committedEvents, sessions } = fakeDb();
    const suspender = new DrizzleAdminUserSuspender(db as never, sessions);

    await suspender.suspendMany({
      userIds: ["u1", "u2", "u1"],
      reason: REASON,
      actorUserId: ACTOR,
      bulk: true,
    });

    expect(log).toEqual([
      "tx:begin",
      "write:u1",
      "write:u2",
      "tx:events",
      "tx:commit",
      "sign-out:u1",
      "sign-out:u2",
    ]);
    expect(committedEvents).toEqual([
      expect.objectContaining({
        aggregateType: "user",
        aggregateId: "u1",
        eventType: "bid.user_suspended",
        producer: "apps/api",
        payload: { reason: REASON, bulk: true },
        actorUserId: ACTOR,
      }),
      expect.objectContaining({
        aggregateId: "u2",
        eventType: "bid.user_suspended",
        payload: { reason: REASON, bulk: true },
        actorUserId: ACTOR,
      }),
    ]);
    expect(writeBidUserProfile).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      expect.objectContaining({ suspendedReason: REASON, suspendedAt: expect.any(Date) }),
    );
  });

  it("leaves no audit event and queues no email when a write fails mid-batch", async () => {
    const { db, log, committedEvents, sessions } = fakeDb({ failOnWriteFor: "u2" });
    const enqueue = vi.fn();
    const suspender = new DrizzleAdminUserSuspender(db as never, sessions, {
      emailService: { enqueue } as never,
    });

    await expect(
      suspender.suspendMany({
        userIds: ["u1", "u2"],
        reason: REASON,
        actorUserId: ACTOR,
        bulk: true,
      }),
    ).rejects.toThrow("write failed");

    expect(log).toContain("tx:rollback");
    expect(log).not.toContain("tx:commit");
    expect(committedEvents).toEqual([]);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("queues the account-suspended email after the transaction commits", async () => {
    const { db, log, sessions } = fakeDb();
    const enqueue = vi.fn(async () => {
      log.push("email");
    });
    const suspender = new DrizzleAdminUserSuspender(db as never, sessions, {
      emailService: { enqueue } as never,
      accountSuspendedSupportEmail: "help@example.com",
    });

    await suspender.suspendMany({
      userIds: ["u1"],
      reason: REASON,
      actorUserId: ACTOR,
      bulk: false,
    });

    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        template: "account-suspended",
        to: "one@example.com",
        userId: "u1",
        vars: { userName: "One", supportContactEmail: "help@example.com" },
      }),
    );
    expect(log.indexOf("email")).toBeGreaterThan(log.indexOf("tx:commit"));
  });

  it("keeps the suspension when the email cannot be queued", async () => {
    const { db, committedEvents, sessions } = fakeDb();
    const suspender = new DrizzleAdminUserSuspender(db as never, sessions, {
      emailService: { enqueue: vi.fn().mockRejectedValue(new Error("queue down")) } as never,
    });

    await expect(
      suspender.suspendMany({ userIds: ["u1"], reason: REASON, actorUserId: ACTOR, bulk: false }),
    ).resolves.toBeUndefined();

    expect(committedEvents).toHaveLength(1);
  });

  it("records an unsuspend audit event with the actor, in one transaction", async () => {
    const { db, log, committedEvents, sessions } = fakeDb();
    const suspender = new DrizzleAdminUserSuspender(db as never, sessions);

    await suspender.unsuspendMany({ userIds: ["u1", "u2"], actorUserId: ACTOR, bulk: true });

    expect(log).toEqual(["tx:begin", "write:u1", "write:u2", "tx:events", "tx:commit"]);
    expect(committedEvents).toEqual([
      expect.objectContaining({
        aggregateId: "u1",
        eventType: "bid.user_unsuspended",
        payload: { bulk: true },
        actorUserId: ACTOR,
      }),
      expect.objectContaining({ aggregateId: "u2", eventType: "bid.user_unsuspended" }),
    ]);
    expect(writeBidUserProfile).toHaveBeenCalledWith(expect.anything(), "u1", {
      suspendedAt: null,
      suspendedReason: null,
    });
  });

  it("signs a single account out once and adds the count to its audit event", async () => {
    const { db, sessions, recorded } = fakeDb();
    const suspender = new DrizzleAdminUserSuspender(db as never, sessions);

    await suspender.suspendMany({
      userIds: ["u1"],
      reason: REASON,
      actorUserId: ACTOR,
      bulk: false,
    });

    expect(sessions.revokeAllForUser).toHaveBeenCalledExactlyOnceWith("u1");
    expect(recorded).toHaveLength(1);
  });

  it("keeps the suspension and signs the others out when one sign-out fails", async () => {
    const { db, sessions, committedEvents, recorded } = fakeDb();
    sessions.revokeAllForUser.mockRejectedValueOnce(new Error("issuer down"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const enqueue = vi.fn();
    const suspender = new DrizzleAdminUserSuspender(db as never, sessions, {
      emailService: { enqueue } as never,
    });

    await expect(
      suspender.suspendMany({
        userIds: ["u1", "u2"],
        reason: REASON,
        actorUserId: ACTOR,
        bulk: true,
      }),
    ).resolves.toBeUndefined();

    expect(sessions.revokeAllForUser).toHaveBeenCalledTimes(2);
    expect(committedEvents).toHaveLength(2);
    // Only the person who was signed out gets a count.
    expect(recorded).toHaveLength(1);
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledWith("suspension_sign_out_failed", { userId: "u1" });
    error.mockRestore();
  });

  it("does not touch sign-ins when unsuspending", async () => {
    const { db, sessions } = fakeDb();
    const suspender = new DrizzleAdminUserSuspender(db as never, sessions);

    await suspender.unsuspendMany({ userIds: ["u1"], actorUserId: ACTOR, bulk: false });

    expect(sessions.revokeAllForUser).not.toHaveBeenCalled();
  });

  it("does nothing for an empty batch", async () => {
    const { db, log, sessions } = fakeDb();
    const suspender = new DrizzleAdminUserSuspender(db as never, sessions);

    await suspender.suspendMany({ userIds: [], reason: REASON, actorUserId: ACTOR, bulk: true });
    await suspender.unsuspendMany({ userIds: [], actorUserId: ACTOR, bulk: true });

    expect(log).toEqual([]);
  });
});
