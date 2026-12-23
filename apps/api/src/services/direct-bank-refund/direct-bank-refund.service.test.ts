import type {
  BankSourceWithNumber,
  CreditNoteFacts,
  DirectBankRefundAuditEntry,
  DirectBankRefundRow,
  IDirectBankRefundRepository,
  NewDirectBankRefund,
  PaymentCreditNotes,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { DirectBankRefundError, DirectBankRefundService } from "./direct-bank-refund.service.js";

const FINANCE = { role: "staff", staffRoles: ["finance"] } as const;
const ANNA = { userId: "user-anna", ...FINANCE } as never;
const BEN = { userId: "user-ben", ...FINANCE } as never;
const NO_ACCESS = { userId: "user-cat", role: "client", staffRoles: undefined } as never;

const PAYMENT = "11111111-1111-4111-8111-111111111111";
const NOTE = "22222222-2222-4222-8222-222222222222";
const NOTE_2 = "33333333-3333-4333-8333-333333333333";
const SECRET_NUMBER = "87654321";
const NOW = new Date("2026-12-23T10:00:00.000Z");

type Note = { gross: number; state: string; cancels: boolean };

function setup(opts: { source?: boolean; notes?: Record<string, Note> } = {}) {
  const rows = new Map<string, DirectBankRefundRow>();
  const audit: DirectBankRefundAuditEntry[] = [];
  const locks: string[] = [];
  const notes: Record<string, Note> = opts.notes ?? {
    [NOTE]: { gross: 10_000, state: "issued", cancels: true },
  };
  const source: BankSourceWithNumber | null =
    opts.source === false
      ? null
      : {
          id: "src-1",
          paymentId: PAYMENT,
          sortCode: "123456",
          accountNumber: SECRET_NUMBER,
          accountLast4: "4321",
          recordedBy: "user-anna",
          recordedAt: NOW,
        };
  const facts = (id: string) => {
    const n = notes[id];
    return n
      ? {
          documentId: id,
          reference: `LAX-BID-CN-${id.slice(0, 4)}`,
          grossPence: n.gross,
          state: n.state,
          product: "bid",
        }
      : null;
  };
  let seq = 0;
  const repo: IDirectBankRefundRepository = {
    recordBankSource: vi.fn(async (input) => {
      const same = source && source.accountNumber === input.accountNumber;
      const masked = {
        id: "src-1",
        paymentId: input.paymentId,
        sortCode: input.sortCode,
        accountLast4: input.accountNumber.slice(-4),
        recordedBy: input.recordedBy,
        recordedAt: NOW,
      };
      return source && !same
        ? { kind: "different_account_on_record" as const, source: masked }
        : { kind: same ? ("unchanged" as const) : ("recorded" as const), source: masked };
    }),
    findBankSource: vi.fn(async () =>
      source ? ({ ...source, accountNumber: undefined } as never) : null,
    ),
    findBankSourceWithNumber: vi.fn(async () => source),
    findCreditNotesForPayment: vi.fn(
      async (): Promise<PaymentCreditNotes> => ({
        paymentFound: true,
        notes: Object.keys(notes).map((id) => ({
          ...(facts(id) as CreditNoteFacts),
          cancelsInvoice: notes[id]?.cancels ?? false,
        })),
      }),
    ),
    findCreditNote: vi.fn(async (id) => facts(id)),
    lockCreditNote: vi.fn(async (id) => {
      locks.push(`credit_note:${id}`);
    }),
    insertRequested: vi.fn(async (input: NewDirectBankRefund) => {
      const existing = [...rows.values()].find((r) => r.idempotencyKey === input.idempotencyKey);
      if (existing) return { refund: existing, created: false };
      seq += 1;
      const row: DirectBankRefundRow = {
        id: `00000000-0000-4000-8000-00000000000${seq}`,
        ...input,
        status: "requested",
        approvedBy: null,
        approvedAt: null,
        paidOn: null,
        recordedBy: null,
        recordedAt: null,
        books: null,
        updatedAt: input.requestedAt,
      };
      rows.set(row.id, row);
      return { refund: row, created: true };
    }),
    findById: vi.fn(async (id) => rows.get(id) ?? null),
    findByIdForUpdate: vi.fn(async (id) => {
      locks.push(`refund:${id}`);
      return rows.get(id) ?? null;
    }),
    findByCreditNote: vi.fn(
      async (id) => [...rows.values()].find((r) => r.creditNoteDocumentId === id) ?? null,
    ),
    othersApprovedOrRecordedPence: vi.fn(async (noteId, excluding) =>
      [...rows.values()]
        .filter(
          (r) =>
            r.creditNoteDocumentId === noteId &&
            r.id !== excluding &&
            (r.status === "approved" || r.status === "recorded"),
        )
        .reduce((sum, r) => sum + r.amountPence, 0),
    ),
    markApproved: vi.fn(async (id, input) => {
      const row = {
        ...(rows.get(id) as DirectBankRefundRow),
        status: "approved" as const,
        approvedBy: input.approverId,
        approvedAt: input.at,
      };
      rows.set(id, row);
      return row;
    }),
    markRecorded: vi.fn(async (id, input) => {
      const row = {
        ...(rows.get(id) as DirectBankRefundRow),
        status: "recorded" as const,
        paidOn: input.paidOn,
        recordedBy: input.actorId,
        recordedAt: input.at,
      };
      rows.set(id, row);
      return row;
    }),
    list: vi.fn(async () => [...rows.values()]),
    appendAudit: vi.fn(async (entry) => {
      audit.push(entry);
    }),
    listAudit: vi.fn(async (id) =>
      audit.filter((a) => a.refundId === id).map((a, i) => ({ ...a, id: i + 1 })),
    ),
  };
  const log = { info: vi.fn() };
  const stripe = { createRefund: vi.fn() };
  const inTransaction = vi.fn();
  const service = new DirectBankRefundService({
    refunds: repo,
    transactions: {
      runInTransaction: async (fn) => {
        inTransaction();
        // A failed step rolls back what it wrote; the fake keeps rows only for committed steps.
        const snapshot = new Map(rows);
        const auditLength = audit.length;
        try {
          return await fn({} as never);
        } catch (error) {
          rows.clear();
          for (const [k, v] of snapshot) rows.set(k, v);
          audit.length = auditLength;
          throw error;
        }
      },
    },
    users: { findById: async (id: string) => ({ id, name: `Name of ${id}` }) as never },
    log,
    now: () => NOW,
  });
  return { service, repo, rows, audit, locks, log, stripe, inTransaction };
}

const body = (over: Record<string, unknown> = {}) => ({
  paymentId: PAYMENT,
  creditNoteDocumentId: NOTE,
  amountPence: 6_000,
  reason: "Buyer paid after the default.",
  ...over,
});

async function requested(ctx: ReturnType<typeof setup>, over = {}, key = "key-0001-abcdef") {
  return ctx.service.request(ANNA, body(over) as never, key);
}

describe("DirectBankRefundService", () => {
  it("requests a refund to the account on record and shows only sort code and last four", async () => {
    const ctx = setup();
    const refund = await requested(ctx);
    expect(refund).toMatchObject({
      status: "requested",
      amountPence: 6_000,
      destination: { sortCode: "123456", accountLast4: "4321" },
      requestedBy: { id: "user-anna" },
      canApprove: false,
      approveRefusal: expect.stringMatching(/different member of staff/),
    });
    expect(ctx.audit.map((a) => a.action)).toEqual(["requested"]);
    // Credit note first, then (later) the refund row: the only locks this feature takes.
    expect(ctx.locks).toEqual([`credit_note:${NOTE}`]);
  });

  it("returns the same refund for the same key, with no second row or audit entry", async () => {
    const ctx = setup();
    const first = await requested(ctx);
    const again = await requested(ctx);
    expect(again.id).toBe(first.id);
    expect(ctx.rows.size).toBe(1);
    expect(ctx.audit).toHaveLength(1);
  });

  it("refuses a second refund on the same credit note, and another person's key", async () => {
    const ctx = setup();
    await requested(ctx);
    await expect(requested(ctx, {}, "key-0002-abcdef")).rejects.toMatchObject({
      code: "refund_exists_for_credit_note",
    });
    await expect(
      ctx.service.request(BEN, body() as never, "key-0001-abcdef"),
    ).rejects.toMatchObject({ code: "refund_exists_for_credit_note" });
  });

  it("refuses when no sending account is on record", async () => {
    const ctx = setup({ source: false });
    await expect(requested(ctx)).rejects.toMatchObject({
      code: "source_account_missing",
      status: 409,
    });
    expect(ctx.rows.size).toBe(0);
  });

  it.each([
    ["more than the credit note has left", { amountPence: 10_001 }, "exceeds_refundable"],
    ["a reason that is too short", { reason: "short" }, "bad_reason"],
  ])("refuses %s", async (_name, over, code) => {
    const ctx = setup();
    await expect(requested(ctx, over)).rejects.toMatchObject({ code });
    // The refusal is kept in the trail, with no refund row to attach to.
    expect(ctx.audit.map((a) => [a.action, a.detail.code])).toEqual([["refused", code]]);
  });

  it("refuses a credit note that is not the cancelling one, not issued, or another invoice's", async () => {
    const ctx = setup({
      notes: {
        [NOTE]: { gross: 10_000, state: "pending", cancels: true },
        [NOTE_2]: { gross: 10_000, state: "issued", cancels: false },
      },
    });
    await expect(requested(ctx)).rejects.toMatchObject({ code: "credit_note_not_issued" });
    await expect(requested(ctx, { creditNoteDocumentId: NOTE_2 })).rejects.toMatchObject({
      code: "credit_note_not_cancelling",
    });
    await expect(
      requested(ctx, { creditNoteDocumentId: "44444444-4444-4444-8444-444444444444" }),
    ).rejects.toMatchObject({ code: "credit_note_missing" });
  });

  it("does not let the requester approve, and keeps the refusal in the trail", async () => {
    const ctx = setup();
    const refund = await requested(ctx);
    const error = await ctx.service.approve(ANNA, refund.id).catch((e) => e);
    expect(error).toBeInstanceOf(DirectBankRefundError);
    expect(error).toMatchObject({ code: "approver_is_requester", status: 403 });
    expect(error.message).toMatch(/different member of staff/);
    expect(ctx.rows.get(refund.id)?.status).toBe("requested");
    expect(ctx.audit.map((a) => a.action)).toEqual(["requested", "refused"]);
    expect(ctx.audit[1]).toMatchObject({ actorId: "user-anna", refundId: refund.id });
  });

  it("lets a different person approve, then leaves a repeated approval alone", async () => {
    const ctx = setup();
    const refund = await requested(ctx);
    const approved = await ctx.service.approve(BEN, refund.id);
    expect(approved).toMatchObject({ status: "approved", approvedBy: { id: "user-ben" } });
    const again = await ctx.service.approve(BEN, refund.id);
    expect(again.status).toBe("approved");
    expect(ctx.audit.filter((a) => a.action === "approved")).toHaveLength(1);
    // Credit note row, then refund row, in every step.
    expect(ctx.locks.slice(-2)).toEqual([`credit_note:${NOTE}`, `refund:${refund.id}`]);
  });

  it("holds the cap across two requests: what is approved already counts", async () => {
    const ctx = setup({
      notes: {
        [NOTE]: { gross: 10_000, state: "issued", cancels: true },
      },
    });
    const first = await requested(ctx, { amountPence: 10_000 });
    await ctx.service.approve(BEN, first.id);
    // Another refund, as a second row on the same note (the table allows one; the rule is the cap).
    ctx.rows.set("other", {
      ...(ctx.rows.get(first.id) as DirectBankRefundRow),
      id: "other",
      idempotencyKey: "other-key-0001",
      status: "requested",
      approvedBy: null,
      approvedAt: null,
      amountPence: 1,
    });
    await expect(ctx.service.approve(BEN, "other")).rejects.toMatchObject({
      code: "exceeds_refundable",
    });
  });

  it("refuses to record before approval, records once, and leaves a second recording alone", async () => {
    const ctx = setup();
    const refund = await requested(ctx);
    await expect(
      ctx.service.record(BEN, refund.id, { paidOn: "2026-12-23" }),
    ).rejects.toMatchObject({ code: "refund_not_approved" });
    await ctx.service.approve(BEN, refund.id);
    const recorded = await ctx.service.record(ANNA, refund.id, { paidOn: "2026-12-23" });
    expect(recorded).toMatchObject({ status: "recorded", paidOn: "2026-12-23" });
    const again = await ctx.service.record(ANNA, refund.id, { paidOn: "2026-12-23" });
    expect(again.status).toBe("recorded");
    expect(ctx.audit.filter((a) => a.action === "recorded_in_books")).toHaveLength(1);
  });

  it("refuses a day paid that has not happened yet or is not a real day", async () => {
    const ctx = setup();
    const refund = await requested(ctx);
    await ctx.service.approve(BEN, refund.id);
    await expect(
      ctx.service.record(BEN, refund.id, { paidOn: "2026-12-24" }),
    ).rejects.toMatchObject({ code: "bad_date" });
    await expect(
      ctx.service.record(BEN, refund.id, { paidOn: "2026-02-30" }),
    ).rejects.toMatchObject({ code: "bad_date" });
  });

  it("answers an unknown refund with not found", async () => {
    const ctx = setup();
    await expect(
      ctx.service.approve(BEN, "99999999-9999-4999-8999-999999999999"),
    ).rejects.toMatchObject({
      code: "refund_not_found",
      status: 404,
    });
  });

  it("tells a second finance viewer they can approve and the requester they cannot", async () => {
    const ctx = setup();
    const refund = await requested(ctx);
    const [forBen] = await ctx.service.list(BEN);
    const [forAnna] = await ctx.service.list(ANNA);
    const [forCat] = await ctx.service.list(NO_ACCESS);
    expect(forBen).toMatchObject({ id: refund.id, canApprove: true, approveRefusal: null });
    expect(forAnna).toMatchObject({ canApprove: false });
    expect(forCat).toMatchObject({ canApprove: false, approveRefusal: null });
  });

  it("gives the trail with names and refusal sentences", async () => {
    const ctx = setup();
    const refund = await requested(ctx);
    await ctx.service.approve(ANNA, refund.id).catch(() => undefined);
    await ctx.service.approve(BEN, refund.id);
    const detail = await ctx.service.get(BEN, refund.id);
    expect(detail.audit.map((a) => a.action)).toEqual(["requested", "refused", "approved"]);
    expect(detail.audit[1]).toMatchObject({
      actor: { name: "Name of user-anna" },
      message: expect.stringMatching(/different member of staff/),
    });
  });

  it("shows the locked destination before a request, and why one cannot be made", async () => {
    const withSource = await setup().service.eligible(PAYMENT);
    expect(withSource.destination).toEqual({ sortCode: "123456", accountLast4: "4321" });
    expect(withSource.creditNotes[0]).toMatchObject({ requestable: true, refundablePence: 10_000 });
    const without = await setup({ source: false }).service.eligible(PAYMENT);
    expect(without.destination).toBeNull();
    expect(without.refusal).toMatch(/No sending account is on record/);
    expect(without.creditNotes[0]?.requestable).toBe(false);
  });

  it("records the sending account once, refuses a different one, and refuses a bad number", async () => {
    const fresh = setup({ source: false });
    const done = await fresh.service.recordBankSource(ANNA, PAYMENT, {
      sortCode: "12-34-56",
      accountNumber: SECRET_NUMBER,
    });
    expect(done).toEqual({
      paymentId: PAYMENT,
      destination: { sortCode: "123456", accountLast4: "4321" },
      result: "recorded",
    });
    const held = setup();
    await expect(
      held.service.recordBankSource(ANNA, PAYMENT, {
        sortCode: "123456",
        accountNumber: "11112222",
      }),
    ).rejects.toMatchObject({ code: "different_account_on_record" });
    await expect(
      held.service.recordBankSource(ANNA, PAYMENT, {
        sortCode: "12345",
        accountNumber: SECRET_NUMBER,
      }),
    ).rejects.toMatchObject({ code: "bad_account" });
  });

  it("refuses a person without finance write access", async () => {
    const ctx = setup();
    await expect(
      ctx.service.request(NO_ACCESS, body() as never, "key-0001-abcdef"),
    ).rejects.toBeInstanceOf(DirectBankRefundError);
    expect(ctx.rows.size).toBe(0);
  });

  it("never shows or logs the full account number, and never calls Stripe", async () => {
    const ctx = setup();
    const outputs: unknown[] = [];
    const refund = await requested(ctx);
    outputs.push(refund);
    outputs.push(await ctx.service.approve(BEN, refund.id));
    outputs.push(await ctx.service.record(BEN, refund.id, { paidOn: "2026-12-23" }));
    outputs.push(await ctx.service.list(BEN), await ctx.service.get(BEN, refund.id));
    outputs.push(await ctx.service.eligible(PAYMENT));
    outputs.push(
      await setup({ source: false }).service.recordBankSource(ANNA, PAYMENT, {
        sortCode: "123456",
        accountNumber: SECRET_NUMBER,
      }),
    );
    const refused = await ctx.service.approve(ANNA, refund.id).catch((e) => e);
    outputs.push(refused.message, refused.facts);
    const seen = JSON.stringify([outputs, ctx.log.info.mock.calls, ctx.audit]);
    expect(seen).not.toContain(SECRET_NUMBER);
    expect(seen).toContain("4321");
    expect(ctx.stripe.createRefund).not.toHaveBeenCalled();
  });
});
