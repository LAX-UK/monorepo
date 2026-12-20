import { emailSuppression } from "@auction/db/schema";
import { describe, expect, it, vi } from "vitest";
import { PostmarkEmailService, emailHash } from "./outbox-service.js";

const NOTICE_VARS = {
  userName: "Ada",
  whenDisplay: "23 October 2026 at 14:05 BST",
  secureAccountUrl: "https://account.lax.bid/account/security",
} as const;

type OutboxLookupRow = { id: string; status: string } | undefined;

function createFakeDb(config: {
  outboxLookups: OutboxLookupRow[];
  suppressionRows?: Array<{ emailHash: string; reason: string }>;
  insertReturning?: OutboxLookupRow[];
}) {
  const outboxLookups = [...config.outboxLookups];
  const insertReturning = [...(config.insertReturning ?? [])];
  const updateCalls: unknown[] = [];
  const insertCalls: unknown[] = [];

  const db = {
    select: (_cols: unknown) => ({
      from: (table: unknown) => ({
        where: (_cond: unknown) => ({
          limit: async (_n: number) => {
            if (table === emailSuppression) return config.suppressionRows ?? [];
            const next = outboxLookups.shift();
            return next ? [next] : [];
          },
        }),
      }),
    }),
    update: (_table: unknown) => ({
      set: (values: unknown) => {
        updateCalls.push(values);
        return { where: async (_cond: unknown) => undefined };
      },
    }),
    insert: (_table: unknown) => ({
      values: (values: unknown) => {
        insertCalls.push(values);
        return {
          onConflictDoNothing: () => ({
            returning: async (_cols: unknown) => {
              const next = insertReturning.shift();
              return next ? [next] : [];
            },
          }),
        };
      },
    }),
  };

  return { db: db as never, updateCalls, insertCalls };
}

describe("PostmarkEmailService.enqueue", () => {
  it("creates a new outbox row and queues a send job when none exists yet", async () => {
    const { db, insertCalls } = createFakeDb({
      outboxLookups: [undefined],
      insertReturning: [{ id: "row-new", status: "pending" }],
    });
    const queue = { add: vi.fn().mockResolvedValue(undefined) };
    const service = new PostmarkEmailService(db, queue);

    const result = await service.enqueue({
      template: "2fa-enabled",
      to: "ada@example.com",
      userId: "u1",
      category: "auth",
      vars: NOTICE_VARS,
    });

    expect(result).toEqual({ outboxId: "row-new" });
    expect(insertCalls).toHaveLength(1);
    expect(queue.add).toHaveBeenCalledWith(
      "send-email",
      { outboxId: "row-new" },
      expect.objectContaining({ jobId: "row-new" }),
    );
  });

  it("persists an explicitly snapshotted Identity recipient for later delivery", async () => {
    const { db, insertCalls } = createFakeDb({
      outboxLookups: [undefined],
      insertReturning: [{ id: "row-snapshot", status: "pending" }],
    });
    const service = new PostmarkEmailService(db, { add: vi.fn().mockResolvedValue(undefined) });

    await service.enqueue({
      template: "verify-email",
      to: "identity@example.com",
      userId: "subject-1",
      category: "auth",
      recipientResolution: "snapshot",
      vars: { verificationUrl: "https://auth.example.com/verify" },
    });

    expect(insertCalls[0]).toEqual(
      expect.objectContaining({
        toSnapshot: "identity@example.com",
        toSnapshotPurgeAt: expect.any(Date),
      }),
    );
  });

  it("includes the snapshotted address in default idempotency for the same subject", async () => {
    const { db, insertCalls } = createFakeDb({
      outboxLookups: [undefined, undefined],
      insertReturning: [
        { id: "row-old-address", status: "pending" },
        { id: "row-new-address", status: "pending" },
      ],
    });
    const service = new PostmarkEmailService(db, { add: vi.fn().mockResolvedValue(undefined) });
    const common = {
      template: "password-changed",
      userId: "subject-1",
      category: "auth",
      recipientResolution: "snapshot",
      vars: NOTICE_VARS,
    } as const;

    await service.enqueue({ ...common, to: "old@example.com" });
    await service.enqueue({ ...common, to: "new@example.com" });

    const [oldRow, newRow] = insertCalls as Array<{ idempotencyKey: string }>;
    expect(oldRow?.idempotencyKey).not.toBe(newRow?.idempotencyKey);
    expect(oldRow?.idempotencyKey).not.toContain("old@example.com");
    expect(newRow?.idempotencyKey).not.toContain("new@example.com");
  });

  it("dedupes without re-queuing when a live (non-failed) row already exists for this idempotency key", async () => {
    const { db, updateCalls } = createFakeDb({
      outboxLookups: [{ id: "row-pending", status: "pending" }],
    });
    const queue = { add: vi.fn().mockResolvedValue(undefined) };
    const service = new PostmarkEmailService(db, queue);

    const result = await service.enqueue({
      template: "2fa-enabled",
      to: "ada@example.com",
      userId: "u1",
      category: "auth",
      vars: NOTICE_VARS,
    });

    expect(result).toEqual({ outboxId: "row-pending" });
    expect(updateCalls).toHaveLength(0);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("re-arms and re-queues a terminally-failed row instead of permanently blocking the notification", async () => {
    // Regression guard: previously, once a (template, user, vars) combination hit
    // status='failed' after 5 attempts, every future enqueue() for that exact
    // combination silently matched the dead row and never sent again.
    const { db, updateCalls } = createFakeDb({
      outboxLookups: [{ id: "row-dead", status: "failed" }],
    });
    const queue = { add: vi.fn().mockResolvedValue(undefined) };
    const service = new PostmarkEmailService(db, queue);

    const result = await service.enqueue({
      template: "2fa-enabled",
      to: "ada@example.com",
      userId: "u1",
      category: "auth",
      vars: NOTICE_VARS,
    });

    expect(result).toEqual({ outboxId: "row-dead" });
    expect(updateCalls).toEqual([
      expect.objectContaining({
        status: "pending",
        attempts: 0,
        lastError: null,
        messageId: null,
        vars: NOTICE_VARS,
      }),
    ]);
    expect(queue.add).toHaveBeenCalledTimes(1);
    const [name, data, opts] = queue.add.mock.calls[0] as [
      string,
      { outboxId: string },
      { jobId: string },
    ];
    expect(name).toBe("send-email");
    expect(data).toEqual({ outboxId: "row-dead" });
    // Must NOT reuse the original jobId (== outboxId): BullMQ dedupes by jobId, so
    // re-adding under the same id would be silently swallowed rather than re-run.
    expect(opts.jobId).not.toBe("row-dead");
    expect(opts.jobId).toContain("row-dead:retry:");
  });

  it("rewrites a re-armed row from the new input, so a purged or erased row sends its real message", async () => {
    // The daily purge and account erasure empty the snapshot and variables of a finished row.
    const { db, updateCalls } = createFakeDb({
      outboxLookups: [{ id: "row-purged", status: "failed" }],
    });
    const service = new PostmarkEmailService(db, { add: vi.fn().mockResolvedValue(undefined) });
    const vars = { verificationUrl: "https://auth.example.com/verify?token=new" };

    await service.enqueue({
      template: "verify-email",
      to: "Identity@Example.com",
      userId: "subject-1",
      category: "auth",
      recipientResolution: "snapshot",
      idempotencyKey: "verify-email:token-hash",
      vars,
    });

    expect(updateCalls).toEqual([
      {
        status: "pending",
        attempts: 0,
        lastError: null,
        messageId: null,
        toEmailHash: emailHash("identity@example.com"),
        toSnapshot: "Identity@Example.com",
        toSnapshotPurgeAt: expect.any(Date),
        vars,
      },
    ]);
  });

  it("re-arms an account-resolved row without a snapshot", async () => {
    const { db, updateCalls } = createFakeDb({
      outboxLookups: [{ id: "row-live", status: "failed" }],
    });
    const service = new PostmarkEmailService(db, { add: vi.fn().mockResolvedValue(undefined) });

    await service.enqueue({
      template: "2fa-enabled",
      to: "ada@example.com",
      userId: "u1",
      category: "auth",
      recipientResolution: "live",
      vars: NOTICE_VARS,
    });

    expect(updateCalls[0]).toMatchObject({
      toSnapshot: null,
      toSnapshotPurgeAt: null,
      vars: NOTICE_VARS,
    });
  });

  it("does not re-queue a 'sent' row (already delivered successfully)", async () => {
    const { db, updateCalls } = createFakeDb({
      outboxLookups: [{ id: "row-sent", status: "sent" }],
    });
    const queue = { add: vi.fn().mockResolvedValue(undefined) };
    const service = new PostmarkEmailService(db, queue);

    const result = await service.enqueue({
      template: "2fa-disabled",
      to: "ada@example.com",
      userId: "u1",
      category: "auth",
      vars: NOTICE_VARS,
    });

    expect(result).toEqual({ outboxId: "row-sent" });
    expect(updateCalls).toHaveLength(0);
    expect(queue.add).not.toHaveBeenCalled();
  });
});

describe("PostmarkEmailService.enqueue suppression", () => {
  async function enqueueWith(
    template: "payment-receipt" | "bid-outbid" | "lot-won" | "lot-ended-seller",
    reason: string,
  ) {
    const { db, insertCalls } = createFakeDb({
      outboxLookups: [undefined],
      suppressionRows: [{ emailHash: "h", reason }],
      insertReturning: [{ id: "row-1", status: "pending" }],
    });
    const queue = { add: vi.fn().mockResolvedValue(undefined) };
    const service = new PostmarkEmailService(db, queue);
    const vars =
      template === "payment-receipt"
        ? { lotTitle: "Blue Vase", amount: "£10.00" }
        : {
            lotTitle: "Blue Vase",
            lotUrl: "https://lax.bid/lots/1",
            unsubscribeUrl: "https://lax.bid/u",
          };
    await service.enqueue({
      template,
      to: "ada@example.com",
      userId: "u1",
      category: "transactional",
      vars: vars as never,
    });
    return insertCalls[0] as { status: string };
  }

  it("still queues a receipt for someone who unsubscribed", async () => {
    expect((await enqueueWith("payment-receipt", "unsubscribe")).status).toBe("pending");
  });

  it("suppresses an optional notification after an unsubscribe", async () => {
    expect((await enqueueWith("lot-ended-seller", "unsubscribe")).status).toBe("suppressed");
  });

  it("still queues the outbid and won emails for someone who unsubscribed", async () => {
    expect((await enqueueWith("bid-outbid", "unsubscribe")).status).toBe("pending");
    expect((await enqueueWith("lot-won", "unsubscribe")).status).toBe("pending");
  });

  it("suppresses a receipt for a hard bounce or complaint", async () => {
    expect((await enqueueWith("payment-receipt", "hard_bounce")).status).toBe("suppressed");
    expect((await enqueueWith("payment-receipt", "complaint")).status).toBe("suppressed");
  });
});

describe("PostmarkEmailService.enqueueInTransaction", () => {
  const input = {
    template: "kyc-approved" as const,
    to: "ada@example.com",
    userId: "u1",
    category: "transactional" as const,
    vars: { userName: "Ada", registerUrl: "https://lax.bid/sales" },
    idempotencyKey: "kyc-approved:u1:session-1:none",
  };

  it("writes the row through the caller's transaction and adds no job to the queue", async () => {
    const own = createFakeDb({ outboxLookups: [] });
    const inTransaction = createFakeDb({
      outboxLookups: [undefined],
      insertReturning: [{ id: "row-tx", status: "pending" }],
    });
    const queue = { add: vi.fn().mockResolvedValue(undefined) };
    const service = new PostmarkEmailService(own.db, queue);

    const result = await service.enqueueInTransaction(inTransaction.db, input);

    expect(result).toEqual({ outboxId: "row-tx" });
    expect(inTransaction.insertCalls).toHaveLength(1);
    expect(inTransaction.insertCalls[0]).toMatchObject({
      idempotencyKey: "kyc-approved:u1:session-1:none",
      userId: "u1",
      status: "pending",
    });
    // The address is neither stored nor in the key: the recipient is read from the account when sent.
    expect(JSON.stringify(inTransaction.insertCalls[0])).not.toContain("ada@example.com");
    expect(own.insertCalls).toHaveLength(0);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("returns the existing row for the same key without writing another", async () => {
    const inTransaction = createFakeDb({ outboxLookups: [{ id: "row-old", status: "pending" }] });
    const service = new PostmarkEmailService(createFakeDb({ outboxLookups: [] }).db, {
      add: vi.fn(),
    });

    const result = await service.enqueueInTransaction(inTransaction.db, input);

    expect(result).toEqual({ outboxId: "row-old" });
    expect(inTransaction.insertCalls).toHaveLength(0);
  });
});

describe("PostmarkEmailService.retryFailedInTransaction", () => {
  const TO = "alex@example.com";
  const row = (over: Record<string, unknown> = {}) => ({
    status: "failed",
    template: "bid-enquiry-reply",
    toEmailHash: emailHash(TO),
    toSnapshot: TO,
    messageId: null,
    ...over,
  });

  function retryDb(found: unknown, suppression?: { reason: string }) {
    const sets: Array<Record<string, unknown>> = [];
    const locked = vi.fn();
    const suppressionLookups = vi.fn();
    const tx = {
      select: () => ({
        from: () => ({
          where: () => ({
            for: (mode: string) => {
              locked(mode);
              return { limit: async () => (found ? [found] : []) };
            },
            // Only the suppression lookup has no row lock.
            limit: async () => {
              suppressionLookups();
              return suppression ? [suppression] : [];
            },
          }),
        }),
      }),
      update: () => ({
        set: (values: Record<string, unknown>) => {
          sets.push(values);
          return { where: async () => undefined };
        },
      }),
    };
    return { tx: tx as never, sets, locked, suppressionLookups };
  }

  const service = new PostmarkEmailService({} as never, { add: vi.fn() });
  const expected = { template: "bid-enquiry-reply" as const, to: TO };

  it("re-arms a failed row in place, under a row lock, and queues no job itself", async () => {
    const add = vi.fn();
    const svc = new PostmarkEmailService({} as never, { add });
    const t = retryDb(row());
    expect(await svc.retryFailedInTransaction(t.tx, "o1", expected)).toBe("requeued");
    expect(t.locked).toHaveBeenCalledWith("update");
    expect(t.sets).toEqual([
      { status: "pending", attempts: 0, lastError: null, messageId: null, nextAttemptAt: null },
    ]);
    expect(add).not.toHaveBeenCalled();
  });

  it("leaves a row that is already queued or being sent, as a repeat of the retry", async () => {
    for (const status of ["pending", "sending"]) {
      const t = retryDb(row({ status }));
      expect(await service.retryFailedInTransaction(t.tx, "o1", expected)).toBe("in_flight");
      expect(t.sets).toEqual([]);
    }
  });

  it("leaves a row that is not failed, is another template, is for another address or was purged", async () => {
    for (const found of [
      row({ status: "sent" }),
      row({ status: "suppressed" }),
      row({ template: "bid-enquiry-received" }),
      row({ toEmailHash: emailHash("someone-else@example.com") }),
      row({ toSnapshot: null }),
      // Postmark accepted it: a retry would send it twice and unlink its delivery events.
      row({ messageId: "pm-123" }),
      undefined,
    ]) {
      const t = retryDb(found);
      expect(await service.retryFailedInTransaction(t.tx, "o1", expected)).toBe("not_retryable");
      expect(t.sets).toEqual([]);
    }
  });

  it("does not look at suppression for a row it already refuses", async () => {
    const t = retryDb(row({ messageId: "pm-123" }), { reason: "hard_bounce" });
    expect(await service.retryFailedInTransaction(t.tx, "o1", expected)).toBe("not_retryable");
    expect(t.suppressionLookups).not.toHaveBeenCalled();
  });

  it("refuses at once when the address bounced, complained or was blocked by hand", async () => {
    for (const reason of ["hard_bounce", "complaint", "manual", "soft_bounce_threshold"]) {
      const t = retryDb(row(), { reason });
      expect(await service.retryFailedInTransaction(t.tx, "o1", expected)).toBe("not_retryable");
      expect(t.suppressionLookups).toHaveBeenCalledOnce();
      expect(t.sets).toEqual([]);
    }
  });

  it("still retries when the address only opted out of optional mail or marketing", async () => {
    for (const reason of ["unsubscribe", "unsubscribed_marketing"]) {
      const t = retryDb(row(), { reason });
      expect(await service.retryFailedInTransaction(t.tx, "o1", expected)).toBe("requeued");
      expect(t.sets).toHaveLength(1);
    }
  });
});
