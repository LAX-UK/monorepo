import type {
  BankSourceSealed,
  CreditNoteFacts,
  DirectBankRefundAuditEntry,
  DirectBankRefundRow,
  DirectBankRefundStatus,
  IDirectBankRefundRepository,
  NewDirectBankRefund,
  PaymentCreditNotes,
  PaymentRefundFacts,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { BankSourceSealer } from "./bank-source-sealer.js";
import { DirectBankRefundError, DirectBankRefundService } from "./direct-bank-refund.service.js";

const FINANCE = { role: "staff", staffRoles: ["finance"] } as const;
const ANNA = { userId: "user-anna", ...FINANCE } as never;
const BEN = { userId: "user-ben", ...FINANCE } as never;
const CAT = { userId: "user-cat", ...FINANCE } as never;
const NO_ACCESS = { userId: "user-dan", role: "client", staffRoles: undefined } as never;

const PAYMENT = "11111111-1111-4111-8111-111111111111";
const NOTE = "22222222-2222-4222-8222-222222222222";
const NOTE_2 = "33333333-3333-4333-8333-333333333333";
const SECRET_NUMBER = "87654321";
const NOW = new Date("2026-12-23T10:00:00.000Z");
const KEY = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

type Note = { gross: number; state: string; cancels: boolean };

/** What the fake payment shows: a captured bank transfer of 10,000 unless a test says otherwise. */
const BANK_PAYMENT: PaymentRefundFacts = {
  paymentId: PAYMENT,
  status: "captured",
  bankTransfer: true,
  stripeRefunded: false,
  receivedPence: 10_000,
  stripeRefundedPence: 0,
  refundedInOtherCurrency: false,
  movedToReinvoicePence: 0,
};

function setup(
  opts: {
    source?: boolean;
    sourceRecordedBy?: string;
    notes?: Record<string, Note>;
    payment?: Partial<PaymentRefundFacts>;
    sealer?: boolean;
  } = {},
) {
  const sealer = BankSourceSealer.fromKey(KEY);
  const rows = new Map<string, DirectBankRefundRow>();
  const audit: DirectBankRefundAuditEntry[] = [];
  const locks: string[] = [];
  const sources: (BankSourceSealed & { supersededAt: Date | null })[] = [];
  const notes: Record<string, Note> = opts.notes ?? {
    [NOTE]: { gross: 10_000, state: "issued", cancels: true },
  };
  const payment: PaymentRefundFacts = { ...BANK_PAYMENT, ...opts.payment };
  let sourceSeq = 0;
  const addSource = (input: {
    sortCode: string;
    number: string;
    recordedBy: string;
    supersedes?: string | undefined;
  }) => {
    sourceSeq += 1;
    const row = {
      id: `src-${sourceSeq}`,
      paymentId: PAYMENT,
      sortCode: input.sortCode,
      accountNumberSealed: sealer.seal(input.number),
      accountLast4: input.number.slice(-4),
      recordedBy: input.recordedBy,
      recordedAt: NOW,
      supersedesId: input.supersedes ?? null,
      supersededAt: null,
    };
    sources.push(row);
    return row;
  };
  if (opts.source !== false) {
    addSource({
      sortCode: "123456",
      number: SECRET_NUMBER,
      recordedBy: opts.sourceRecordedBy ?? "user-anna",
    });
  }
  const current = () => sources.find((s) => s.supersededAt === null) ?? null;
  const masked = (s: BankSourceSealed | null) => {
    if (!s) return null;
    const { accountNumberSealed: _sealed, ...rest } = s as BankSourceSealed;
    return rest as never;
  };
  const facts = (id: string): CreditNoteFacts | null => {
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
  const live = (r: DirectBankRefundRow) => r.status !== "withdrawn";
  const repo: IDirectBankRefundRepository = {
    lockPayment: vi.fn(async (id) => {
      locks.push(`payment:${id}`);
      return id === PAYMENT;
    }),
    findBankSource: vi.fn(async () => masked(current())),
    findBankSourceById: vi.fn(async (id) => masked(sources.find((s) => s.id === id) ?? null)),
    findBankSourceSealed: vi.fn(async () => current()),
    findBankSourceSealedById: vi.fn(async (id) => sources.find((s) => s.id === id) ?? null),
    insertBankSource: vi.fn(async (input) => {
      if (input.supersedes) {
        const old = sources.find((s) => s.id === input.supersedes);
        if (old) old.supersededAt = input.at;
      }
      if (current()) return null;
      // The real row holds the sealed value; the fake keeps what the service sealed.
      sourceSeq += 1;
      const row = {
        id: `src-${sourceSeq}`,
        paymentId: input.paymentId,
        sortCode: input.sortCode,
        accountNumberSealed: input.accountNumberSealed,
        accountLast4: input.accountLast4,
        recordedBy: input.recordedBy,
        recordedAt: input.at,
        supersedesId: input.supersedes ?? null,
        supersededAt: null,
      };
      sources.push(row);
      return masked(row);
    }),
    hasLiveRefundForPayment: vi.fn(async () => [...rows.values()].some(live)),
    otherRefundsOnPaymentPence: vi.fn(
      async (_paymentId, excluding, statuses: readonly DirectBankRefundStatus[]) =>
        [...rows.values()]
          .filter((r) => r.id !== excluding && statuses.includes(r.status))
          .reduce((sum, r) => sum + r.amountPence, 0),
    ),
    findCreditNotesForPayment: vi.fn(
      async (): Promise<PaymentCreditNotes> => ({
        paymentFound: true,
        payment,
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
        withdrawnBy: null,
        withdrawnAt: null,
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
      async (id) =>
        [...rows.values()].find((r) => r.creditNoteDocumentId === id && live(r)) ?? null,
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
    markWithdrawn: vi.fn(async (id, input) => {
      const row = {
        ...(rows.get(id) as DirectBankRefundRow),
        status: "withdrawn" as const,
        withdrawnBy: input.actorId,
        withdrawnAt: input.at,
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
  const service = new DirectBankRefundService({
    refunds: repo,
    sealer: opts.sealer === false ? null : sealer,
    transactions: {
      runInTransaction: async (fn) => {
        // A failed step rolls back what it wrote; the fake keeps rows only for committed steps.
        const snapshot = new Map(rows);
        const auditLength = audit.length;
        const sourceSnapshot = sources.map((s) => ({ ...s }));
        try {
          return await fn({} as never);
        } catch (error) {
          rows.clear();
          for (const [k, v] of snapshot) rows.set(k, v);
          audit.length = auditLength;
          sources.splice(0, sources.length, ...sourceSnapshot);
          throw error;
        }
      },
    },
    users: { findById: async (id: string) => ({ id, name: `Name of ${id}` }) as never },
    log,
    now: () => NOW,
  });
  return { service, repo, rows, audit, locks, log, stripe, sources, sealer };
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
      sourceRecordedBy: { id: "user-anna" },
      requestedBy: { id: "user-anna" },
      canApprove: false,
      approveRefusal: expect.stringMatching(/different member of staff/),
    });
    expect(ctx.audit.map((a) => a.action)).toEqual(["requested"]);
    // The payment first (the global order), then the credit note: the only locks this feature takes.
    expect(ctx.locks).toEqual([`payment:${PAYMENT}`, `credit_note:${NOTE}`]);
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

  describe("the payment is checked, not only the credit note", () => {
    const bigNote = { [NOTE]: { gross: 4_500, state: "issued", cancels: true } };

    it("caps a part-payment of 1,000 on a 4,500 invoice at 1,000", async () => {
      const ctx = setup({ notes: bigNote, payment: { status: "pending", receivedPence: 1_000 } });
      const eligible = await ctx.service.eligible(PAYMENT);
      expect(eligible.paymentRefundablePence).toBe(1_000);
      expect(eligible.creditNotes[0]).toMatchObject({
        grossPence: 4_500,
        refundablePence: 1_000,
        requestable: true,
      });
      await expect(requested(ctx, { amountPence: 1_001 })).rejects.toMatchObject({
        code: "exceeds_refundable",
      });
      expect(ctx.rows.size).toBe(0);
      const ok = await requested(ctx, { amountPence: 1_000 }, "key-0002-abcdef");
      expect(ok.amountPence).toBe(1_000);
    });

    it("takes other refunds on the payment and what a re-invoice moved off the cap", async () => {
      const ctx = setup({
        notes: bigNote,
        payment: { receivedPence: 4_500, movedToReinvoicePence: 1_500 },
      });
      expect((await ctx.service.eligible(PAYMENT)).creditNotes[0]?.refundablePence).toBe(3_000);
      await expect(requested(ctx, { amountPence: 3_001 })).rejects.toMatchObject({
        code: "exceeds_refundable",
      });
      await expect(requested(ctx, { amountPence: 3_000 }, "key-0002-abcdef")).resolves.toBeTruthy();
    });

    it("takes a part refund Stripe made off the cap, though the payment is still captured", async () => {
      // £500 refunded through Stripe leaves the payment captured with no Stripe refund id.
      const ctx = setup({
        notes: bigNote,
        payment: { receivedPence: 4_500, stripeRefundedPence: 500 },
      });
      expect((await ctx.service.eligible(PAYMENT)).creditNotes[0]?.refundablePence).toBe(4_000);
      await expect(requested(ctx, { amountPence: 4_500 })).rejects.toMatchObject({
        code: "exceeds_refundable",
      });
      expect(ctx.rows.size).toBe(0);
      await expect(requested(ctx, { amountPence: 4_000 }, "key-0002-abcdef")).resolves.toBeTruthy();
    });

    it("refuses once Stripe's part refunds, or a refund in another currency, leave nothing", async () => {
      const gone = setup({ payment: { receivedPence: 4_500, stripeRefundedPence: 4_500 } });
      await expect(requested(gone)).rejects.toMatchObject({ code: "payment_not_received" });
      const mixed = setup({ payment: { refundedInOtherCurrency: true } });
      await expect(requested(mixed)).rejects.toMatchObject({ code: "payment_already_refunded" });
    });

    it("re-checks Stripe's part refunds at approval", async () => {
      const ctx = setup({ notes: bigNote, payment: { receivedPence: 4_500 } });
      const refund = await requested(ctx, { amountPence: 4_500 });
      (ctx.repo.findCreditNotesForPayment as ReturnType<typeof vi.fn>).mockResolvedValue({
        paymentFound: true,
        payment: { ...BANK_PAYMENT, receivedPence: 4_500, stripeRefundedPence: 500 },
        notes: [],
      });
      await expect(ctx.service.approve(BEN, refund.id)).rejects.toMatchObject({
        code: "exceeds_refundable",
      });
      expect(ctx.rows.get(refund.id)?.status).toBe("requested");
    });

    it("refuses a card payment, and keeps the refusal in the trail", async () => {
      const ctx = setup({ payment: { bankTransfer: false } });
      await expect(requested(ctx)).rejects.toMatchObject({
        code: "payment_not_bank_transfer",
        status: 409,
      });
      expect(ctx.rows.size).toBe(0);
      expect(ctx.audit.map((a) => a.detail.code)).toEqual(["payment_not_bank_transfer"]);
      const eligible = await ctx.service.eligible(PAYMENT);
      expect(eligible.refusal).toMatch(/card payment goes back to the card/);
      expect(eligible.creditNotes[0]?.requestable).toBe(false);
    });

    it.each([
      ["a payment Stripe already refunded", { stripeRefunded: true }, "payment_already_refunded"],
      [
        "a payment with no money received",
        { status: "pending", receivedPence: 0 },
        "payment_not_received",
      ],
    ])("refuses %s", async (_name, payment, code) => {
      const ctx = setup({ payment });
      await expect(requested(ctx)).rejects.toMatchObject({ code });
      expect(ctx.rows.size).toBe(0);
    });

    it("re-checks the payment at approval: Stripe refunded it after the request", async () => {
      const payment: PaymentRefundFacts = { ...BANK_PAYMENT };
      const ctx = setup({ payment });
      const refund = await requested(ctx);
      Object.assign(payment, { stripeRefunded: true });
      // The fake reads its own copy; mutate through the repository's view.
      (ctx.repo.findCreditNotesForPayment as ReturnType<typeof vi.fn>).mockResolvedValue({
        paymentFound: true,
        payment: { ...BANK_PAYMENT, stripeRefunded: true },
        notes: [],
      });
      await expect(ctx.service.approve(BEN, refund.id)).rejects.toMatchObject({
        code: "payment_already_refunded",
      });
      expect(ctx.rows.get(refund.id)?.status).toBe("requested");
    });
  });

  it("does not let the requester approve, and keeps the refusal in the trail", async () => {
    const ctx = setup({ sourceRecordedBy: "user-cat" });
    const refund = await requested(ctx);
    const error = await ctx.service.approve(ANNA, refund.id).catch((e) => e);
    expect(error).toBeInstanceOf(DirectBankRefundError);
    expect(error).toMatchObject({ code: "approver_is_requester", status: 403 });
    expect(error.message).toMatch(/different member of staff/);
    expect(ctx.rows.get(refund.id)?.status).toBe("requested");
    expect(ctx.audit.map((a) => a.action)).toEqual(["requested", "refused"]);
    expect(ctx.audit[1]).toMatchObject({ actorId: "user-anna", refundId: refund.id });
  });

  it("does not let the person who recorded the sending account approve a refund to it", async () => {
    // Anna recorded the account; Ben asks; Anna cannot approve, Cat can.
    const ctx = setup({ sourceRecordedBy: "user-anna" });
    const refund = await ctx.service.request(BEN, body() as never, "key-0001-abcdef");
    const error = await ctx.service.approve(ANNA, refund.id).catch((e) => e);
    expect(error).toMatchObject({ code: "approver_recorded_source", status: 403 });
    expect(error.message).toMatch(/You recorded the account/);
    expect(ctx.rows.get(refund.id)?.status).toBe("requested");
    expect(ctx.audit.at(-1)).toMatchObject({ action: "refused", actorId: "user-anna" });
    const [forAnna] = await ctx.service.list(ANNA);
    expect(forAnna).toMatchObject({
      canApprove: false,
      approveRefusal: expect.stringMatching(/You recorded the account/),
      sourceRecordedBy: { id: "user-anna", name: "Name of user-anna" },
    });
    const approved = await ctx.service.approve(CAT, refund.id);
    expect(approved).toMatchObject({ status: "approved", approvedBy: { id: "user-cat" } });
  });

  it("lets a different person approve, then leaves a repeated approval alone", async () => {
    const ctx = setup();
    const refund = await requested(ctx);
    const approved = await ctx.service.approve(BEN, refund.id);
    expect(approved).toMatchObject({ status: "approved", approvedBy: { id: "user-ben" } });
    const again = await ctx.service.approve(BEN, refund.id);
    expect(again.status).toBe("approved");
    expect(ctx.audit.filter((a) => a.action === "approved")).toHaveLength(1);
    // The payment, then the credit note row, then the refund row, in every step.
    expect(ctx.locks.slice(-3)).toEqual([
      `payment:${PAYMENT}`,
      `credit_note:${NOTE}`,
      `refund:${refund.id}`,
    ]);
  });

  it("holds the cap across two requests: what is approved already counts", async () => {
    const ctx = setup({
      notes: {
        [NOTE]: { gross: 10_000, state: "issued", cancels: true },
      },
      // The payment has the money, so it is the credit note's own cap that is held here.
      payment: { receivedPence: 20_000 },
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
    const ctx = setup({ sourceRecordedBy: "user-cat" });
    const refund = await requested(ctx);
    const [forBen] = await ctx.service.list(BEN);
    const [forAnna] = await ctx.service.list(ANNA);
    const [forDan] = await ctx.service.list(NO_ACCESS);
    expect(forBen).toMatchObject({ id: refund.id, canApprove: true, approveRefusal: null });
    expect(forAnna).toMatchObject({ canApprove: false });
    expect(forDan).toMatchObject({ canApprove: false, canWithdraw: false, approveRefusal: null });
  });

  it("gives the trail with names and refusal sentences", async () => {
    const ctx = setup({ sourceRecordedBy: "user-cat" });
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

  it("shows the locked destination and who recorded it before a request, and why one cannot be made", async () => {
    const withSource = await setup().service.eligible(PAYMENT);
    expect(withSource.destination).toEqual({ sortCode: "123456", accountLast4: "4321" });
    expect(withSource.sourceRecordedBy).toMatchObject({ id: "user-anna" });
    expect(withSource.creditNotes[0]).toMatchObject({ requestable: true, refundablePence: 10_000 });
    const without = await setup({ source: false }).service.eligible(PAYMENT);
    expect(without.destination).toBeNull();
    expect(without.refusal).toMatch(/No sending account is on record/);
    expect(without.creditNotes[0]?.requestable).toBe(false);
  });

  describe("withdrawing a mistaken request", () => {
    it("frees the credit note, is audited with its reason, and a new request can be made", async () => {
      const ctx = setup({ sourceRecordedBy: "user-cat" });
      const refund = await requested(ctx);
      const withdrawn = await ctx.service.withdraw(ANNA, refund.id, {
        reason: "Asked on the wrong payment.",
      });
      expect(withdrawn).toMatchObject({
        status: "withdrawn",
        withdrawnBy: { id: "user-anna" },
        canApprove: false,
        canWithdraw: false,
      });
      expect(ctx.audit.at(-1)).toMatchObject({
        action: "withdrawn",
        actorId: "user-anna",
        detail: { reason: "Asked on the wrong payment.", wasStatus: "requested" },
      });
      // Withdrawing again leaves it as it is.
      await ctx.service.withdraw(ANNA, refund.id, { reason: "Asked on the wrong payment." });
      expect(ctx.audit.filter((a) => a.action === "withdrawn")).toHaveLength(1);
      // The withdrawn request's key cannot be replayed into a live request.
      await expect(requested(ctx, {}, "key-0001-abcdef")).rejects.toMatchObject({
        code: "idempotency_key_in_use",
      });
      // The credit note is free: a fresh key asks again.
      const again = await requested(ctx, {}, "key-0002-abcdef");
      expect(again.status).toBe("requested");
    });

    it("lets finance other than the requester withdraw a request", async () => {
      const ctx = setup({ sourceRecordedBy: "user-cat" });
      const refund = await requested(ctx);
      const withdrawn = await ctx.service.withdraw(CAT, refund.id, {
        reason: "The buyer paid by another route.",
      });
      expect(withdrawn.status).toBe("withdrawn");
      expect(ctx.audit.at(-1)?.detail).toMatchObject({ wasStatus: "requested" });
    });

    it("refuses to withdraw an approved refund, because the money may already have left the bank", async () => {
      const ctx = setup({ sourceRecordedBy: "user-cat" });
      const refund = await requested(ctx);
      const approved = await ctx.service.approve(BEN, refund.id);
      expect(approved.canWithdraw).toBe(false);
      await expect(
        ctx.service.withdraw(CAT, refund.id, { reason: "The buyer paid by another route." }),
      ).rejects.toMatchObject({ code: "approved_cannot_withdraw", status: 409 });
      expect(ctx.rows.get(refund.id)?.status).toBe("approved");
      expect(ctx.audit.some((a) => a.action === "withdrawn")).toBe(false);
      // The refusal is audited, and a refund still awaiting approval can still be withdrawn.
      expect(ctx.audit.at(-1)?.detail).toMatchObject({ code: "approved_cannot_withdraw" });
    });

    it("refuses a recorded refund, a withdrawn one's approval or recording, and a person without access", async () => {
      const ctx = setup({ sourceRecordedBy: "user-cat" });
      const recorded = await requested(ctx);
      await ctx.service.approve(BEN, recorded.id);
      await ctx.service.record(BEN, recorded.id, { paidOn: "2026-12-23" });
      await expect(
        ctx.service.withdraw(ANNA, recorded.id, { reason: "Changed my mind about it." }),
      ).rejects.toMatchObject({ code: "already_recorded" });

      const other = setup({ sourceRecordedBy: "user-cat" });
      const refund = await requested(other);
      await other.service.withdraw(ANNA, refund.id, { reason: "Asked on the wrong payment." });
      await expect(other.service.approve(BEN, refund.id)).rejects.toMatchObject({
        code: "already_withdrawn",
      });
      await expect(
        other.service.record(BEN, refund.id, { paidOn: "2026-12-23" }),
      ).rejects.toMatchObject({ code: "already_withdrawn" });
      await expect(
        other.service.withdraw(NO_ACCESS, refund.id, { reason: "Asked on the wrong payment." }),
      ).rejects.toMatchObject({ code: "bad_actor" });
      await expect(
        other.service.withdraw(ANNA, refund.id, { reason: "short" }),
      ).rejects.toMatchObject({ code: "bad_withdrawal" });
    });
  });

  describe("recording the sending account", () => {
    it("seals the number, stores who recorded it, audits it, and shows the mask only", async () => {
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
      const [stored] = fresh.sources;
      expect(stored?.accountNumberSealed).toMatch(/^v1:/);
      expect(stored?.accountNumberSealed).not.toContain(SECRET_NUMBER);
      expect(fresh.sealer.open(stored?.accountNumberSealed ?? "")).toBe(SECRET_NUMBER);
      expect(stored).toMatchObject({ recordedBy: "user-anna", accountLast4: "4321" });
      expect(fresh.audit).toEqual([
        expect.objectContaining({
          action: "source_recorded",
          paymentId: PAYMENT,
          actorId: "user-anna",
          detail: { destination: { sortCode: "123456", accountLast4: "4321" } },
        }),
      ]);
      expect(fresh.locks).toEqual([`payment:${PAYMENT}`]);
    });

    it("leaves the same account alone, refuses a different one, and refuses a bad number", async () => {
      const held = setup();
      await expect(
        held.service.recordBankSource(ANNA, PAYMENT, {
          sortCode: "123456",
          accountNumber: SECRET_NUMBER,
        }),
      ).resolves.toMatchObject({ result: "unchanged" });
      expect(held.audit).toHaveLength(0);
      await expect(
        held.service.recordBankSource(ANNA, PAYMENT, {
          sortCode: "123456",
          accountNumber: "11112222",
        }),
      ).rejects.toMatchObject({ code: "different_account_on_record" });
      expect(held.audit.map((a) => a.action)).toEqual(["refused"]);
      await expect(
        held.service.recordBankSource(ANNA, PAYMENT, {
          sortCode: "12345",
          accountNumber: SECRET_NUMBER,
        }),
      ).rejects.toMatchObject({ code: "bad_account" });
      expect(held.sources).toHaveLength(1);
    });

    it("accepts bank-transfer payments only", async () => {
      const card = setup({ source: false, payment: { bankTransfer: false } });
      await expect(
        card.service.recordBankSource(ANNA, PAYMENT, {
          sortCode: "123456",
          accountNumber: SECRET_NUMBER,
        }),
      ).rejects.toMatchObject({ code: "payment_not_bank_transfer" });
      expect(card.sources).toHaveLength(0);
    });

    it("stores nothing, and says so, when the encryption key is not set up", async () => {
      const keyless = setup({ source: false, sealer: false });
      await expect(
        keyless.service.recordBankSource(ANNA, PAYMENT, {
          sortCode: "123456",
          accountNumber: SECRET_NUMBER,
        }),
      ).rejects.toMatchObject({ code: "source_sealing_unavailable", status: 503 });
      expect(keyless.sources).toHaveLength(0);
    });

    it("refuses a person without finance write access", async () => {
      const ctx = setup({ source: false });
      await expect(
        ctx.service.recordBankSource(NO_ACCESS, PAYMENT, {
          sortCode: "123456",
          accountNumber: SECRET_NUMBER,
        }),
      ).rejects.toMatchObject({ code: "bad_actor" });
    });
  });

  describe("correcting the sending account", () => {
    const fix = {
      sortCode: "654321",
      accountNumber: "11223344",
      reason: "Typed the wrong digits.",
    };

    it("adds a superseding record with a reason, audited, while no request is live", async () => {
      const ctx = setup();
      const done = await ctx.service.correctBankSource(BEN, PAYMENT, fix);
      expect(done).toEqual({
        paymentId: PAYMENT,
        destination: { sortCode: "654321", accountLast4: "3344" },
        result: "superseded",
      });
      expect(ctx.sources).toHaveLength(2);
      expect(ctx.sources[0]?.supersededAt).toEqual(NOW);
      expect(ctx.sources[1]).toMatchObject({ supersedesId: "src-1", recordedBy: "user-ben" });
      expect(ctx.audit.at(-1)).toMatchObject({
        action: "source_superseded",
        paymentId: PAYMENT,
        actorId: "user-ben",
        detail: {
          from: { sortCode: "123456", accountLast4: "4321" },
          to: { sortCode: "654321", accountLast4: "3344" },
          previouslyRecordedBy: "user-anna",
          reason: "Typed the wrong digits.",
        },
      });
      expect((await ctx.service.eligible(PAYMENT)).destination).toEqual({
        sortCode: "654321",
        accountLast4: "3344",
      });
    });

    it("is refused while a request is live, and allowed once it is withdrawn", async () => {
      const ctx = setup({ sourceRecordedBy: "user-cat" });
      const refund = await requested(ctx);
      await expect(ctx.service.correctBankSource(BEN, PAYMENT, fix)).rejects.toMatchObject({
        code: "source_has_active_refund",
      });
      expect(ctx.sources).toHaveLength(1);
      await ctx.service.withdraw(ANNA, refund.id, { reason: "Asked on the wrong payment." });
      await expect(ctx.service.correctBankSource(BEN, PAYMENT, fix)).resolves.toMatchObject({
        result: "superseded",
      });
    });

    it("refuses the same account, a missing one, a short reason and a missing key", async () => {
      const ctx = setup();
      await expect(
        ctx.service.correctBankSource(BEN, PAYMENT, {
          ...fix,
          sortCode: "123456",
          accountNumber: SECRET_NUMBER,
        }),
      ).rejects.toMatchObject({ code: "source_unchanged" });
      await expect(
        ctx.service.correctBankSource(BEN, PAYMENT, { ...fix, reason: "typo" }),
      ).rejects.toMatchObject({ code: "bad_reason" });
      await expect(
        setup({ source: false }).service.correctBankSource(BEN, PAYMENT, fix),
      ).rejects.toMatchObject({ code: "source_account_missing" });
      await expect(
        setup({ sealer: false }).service.correctBankSource(BEN, PAYMENT, fix),
      ).rejects.toMatchObject({ code: "source_sealing_unavailable" });
      expect(ctx.sources).toHaveLength(1);
    });

    it("leaves a refund locked to the account it was asked for, whatever is current now", async () => {
      const ctx = setup({ sourceRecordedBy: "user-cat" });
      const refund = await requested(ctx);
      await ctx.service.withdraw(ANNA, refund.id, { reason: "Asked on the wrong payment." });
      await ctx.service.correctBankSource(BEN, PAYMENT, fix);
      const [row] = await ctx.service.list(BEN);
      expect(row?.destination).toEqual({ sortCode: "123456", accountLast4: "4321" });
    });
  });

  it("refuses a person without finance write access", async () => {
    const ctx = setup();
    await expect(
      ctx.service.request(NO_ACCESS, body() as never, "key-0001-abcdef"),
    ).rejects.toBeInstanceOf(DirectBankRefundError);
    expect(ctx.rows.size).toBe(0);
  });

  it("never shows or logs the full account number, and never calls Stripe", async () => {
    const ctx = setup({ sourceRecordedBy: "user-cat" });
    const outputs: unknown[] = [];
    const refund = await requested(ctx);
    outputs.push(refund);
    outputs.push(await ctx.service.approve(BEN, refund.id));
    outputs.push(await ctx.service.record(BEN, refund.id, { paidOn: "2026-12-23" }));
    outputs.push(await ctx.service.list(BEN), await ctx.service.get(BEN, refund.id));
    outputs.push(await ctx.service.eligible(PAYMENT));
    const fresh = setup({ source: false });
    outputs.push(
      await fresh.service.recordBankSource(ANNA, PAYMENT, {
        sortCode: "123456",
        accountNumber: SECRET_NUMBER,
      }),
    );
    outputs.push(
      await fresh.service.correctBankSource(BEN, PAYMENT, {
        sortCode: "123456",
        accountNumber: "11112222",
        reason: "Typed the wrong digits.",
      }),
    );
    const refused = await ctx.service.approve(ANNA, refund.id).catch((e) => e);
    outputs.push(refused.message, refused.facts);
    const seen = JSON.stringify([
      outputs,
      ctx.log.info.mock.calls,
      ctx.audit,
      fresh.log.info.mock.calls,
      fresh.audit,
    ]);
    expect(seen).not.toContain(SECRET_NUMBER);
    expect(seen).not.toContain("11112222");
    expect(seen).toContain("4321");
    expect(ctx.stripe.createRefund).not.toHaveBeenCalled();
  });
});
