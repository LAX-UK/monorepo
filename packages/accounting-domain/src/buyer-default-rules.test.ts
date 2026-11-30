import { describe, expect, it } from "vitest";
import {
  type DirectBankRefund,
  type FundsSource,
  approveDirectBankRefund,
  cancellationOf,
  checkVoid,
  lockRefundDestination,
  planReinvoiceAfterCreditNote,
  recordDirectBankRefundInBooks,
  requestDirectBankRefund,
} from "./buyer-default-rules.js";

const SENDER = { sortCode: "20-00-00", accountNumber: "5566 7788" };
const OTHER = { sortCode: "40-11-22", accountNumber: "11112222" };

describe("rule 1: void refused once sent", () => {
  it("refuses to void an invoice the buyer was sent, even one raised in error", () => {
    const sent = checkVoid({ sentToBuyer: true, raisedInError: true });
    expect(sent.ok).toBe(false);
    if (!sent.ok) expect(sent.refusal.code).toBe("invoice_sent");
    expect(cancellationOf({ sentToBuyer: true, raisedInError: false })).toBe("credit_note");
  });

  it("refuses to void an unsent invoice that was not raised in error", () => {
    const r = checkVoid({ sentToBuyer: false, raisedInError: false });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.refusal.code).toBe("not_raised_in_error");
  });

  it("voids only an invoice raised in error and never sent", () => {
    expect(checkVoid({ sentToBuyer: false, raisedInError: true })).toEqual({
      ok: true,
      value: "void",
    });
    expect(cancellationOf({ sentToBuyer: false, raisedInError: true })).toBe("void");
  });
});

describe("rule 2: re-invoice after a credit note", () => {
  const credited = {
    invoiceId: "inv-1",
    lotId: "lot-1",
    buyerLegalEntityId: "le-buyer",
    totalPence: 125_000,
    creditNoteReference: "LAX-BID-CN-dft-inv-1",
    creditedPence: 125_000,
  };
  const pay = (paymentId: string, amountPence: number) => ({
    paymentId,
    payerLegalEntityId: "le-buyer",
    amountPence,
  });

  it("keeps the credit note and raises one new invoice for the same lot, applying the payment", () => {
    const r = planReinvoiceAfterCreditNote(credited, pay("pay-9", 125_000), null);
    expect(r).toEqual({
      ok: true,
      value: {
        kind: "raise_new_invoice",
        creditNoteStays: "LAX-BID-CN-dft-inv-1",
        newInvoice: {
          lotId: "lot-1",
          buyerLegalEntityId: "le-buyer",
          totalPence: 125_000,
          followsInvoiceId: "inv-1",
          idempotencyKey: "reinvoice:inv-1",
        },
        allocation: { paymentId: "pay-9", amountPence: 125_000 },
      },
    });
  });

  it("keys the new invoice on the credited invoice alone, whichever payment asks", () => {
    const a = planReinvoiceAfterCreditNote(credited, pay("pay-1", 1), null);
    const b = planReinvoiceAfterCreditNote(credited, pay("pay-2", 2), null);
    expect(a.ok && a.value.kind === "raise_new_invoice" && a.value.newInvoice.idempotencyKey).toBe(
      "reinvoice:inv-1",
    );
    expect(b.ok && b.value.kind === "raise_new_invoice" && b.value.newInvoice.idempotencyKey).toBe(
      "reinvoice:inv-1",
    );
  });

  it("applies a second part payment to the invoice already raised, never a second invoice", () => {
    const small = { ...credited, totalPence: 10_000, creditedPence: 10_000 };
    const first = planReinvoiceAfterCreditNote(small, pay("p1", 6_000), null);
    expect(first.ok && first.value.kind).toBe("raise_new_invoice");

    const followUp = {
      invoiceId: "inv-2",
      totalPence: 10_000,
      paidPence: 6_000,
      appliedPaymentIds: ["p1"],
    };
    const second = planReinvoiceAfterCreditNote(small, pay("p2", 6_000), followUp);
    expect(!second.ok && second.refusal.code).toBe("overpaid");

    const fits = planReinvoiceAfterCreditNote(small, pay("p2", 4_000), followUp);
    expect(fits).toEqual({
      ok: true,
      value: {
        kind: "apply_to_follow_up",
        creditNoteStays: "LAX-BID-CN-dft-inv-1",
        followUpInvoiceId: "inv-2",
        allocation: { paymentId: "p2", amountPence: 4_000 },
        remainingPence: 0,
      },
    });

    const paidUp = { ...followUp, paidPence: 10_000, appliedPaymentIds: ["p1", "p2"] };
    const third = planReinvoiceAfterCreditNote(small, pay("p3", 1), paidUp);
    expect(!third.ok && third.refusal.code).toBe("overpaid");
  });

  it("treats a retried payment that is already applied as done", () => {
    const followUp = {
      invoiceId: "inv-2",
      totalPence: 125_000,
      paidPence: 125_000,
      appliedPaymentIds: ["pay-9"],
    };
    expect(planReinvoiceAfterCreditNote(credited, pay("pay-9", 125_000), followUp)).toEqual({
      ok: true,
      value: { kind: "already_applied", followUpInvoiceId: "inv-2", paymentId: "pay-9" },
    });
  });

  it.each([
    [{ ...credited, creditNoteReference: null }, 100, "le-buyer", "invoice_not_credited"],
    [{ ...credited, creditedPence: 25_000 }, 100, "le-buyer", "partly_credited"],
    [credited, 100, "le-someone-else", "payer_mismatch"],
    [credited, 125_001, "le-buyer", "overpaid"],
    [credited, 10.5, "le-buyer", "bad_amount"],
    [credited, 0, "le-buyer", "bad_amount"],
  ] as const)("refuses %#", (invoice, amountPence, payer, code) => {
    const r = planReinvoiceAfterCreditNote(
      invoice,
      { paymentId: "pay-9", payerLegalEntityId: payer, amountPence },
      null,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.refusal.code).toBe(code);
  });
});

describe("rule 3: refund destination locked to the source account", () => {
  it("refunds a card payment through Stripe and refuses a typed-in account", () => {
    const card: FundsSource = { rail: "card", chargeId: "ch_1" };
    expect(lockRefundDestination(card)).toEqual({
      ok: true,
      value: { via: "stripe", chargeId: "ch_1", expectedAccount: null },
    });
    const typed = lockRefundDestination(card, SENDER);
    expect(!typed.ok && typed.refusal.code).toBe("destination_not_source");
  });

  it("refunds a Stripe bank transfer through Stripe to the reported sender only", () => {
    const source: FundsSource = { rail: "stripe_bank_transfer", chargeId: "ch_2", sender: SENDER };
    expect(lockRefundDestination(source)).toEqual({
      ok: true,
      value: {
        via: "stripe",
        chargeId: "ch_2",
        expectedAccount: { sortCode: "200000", accountNumber: "55667788" },
      },
    });
    expect(
      lockRefundDestination(source, { sortCode: "200000", accountNumber: "55667788" }).ok,
    ).toBe(true);
    const other = lockRefundDestination(source, OTHER);
    expect(!other.ok && other.refusal.code).toBe("destination_not_source");
  });

  it("refuses a Stripe bank transfer whose sending account Stripe did not report", () => {
    const r = lockRefundDestination({
      rail: "stripe_bank_transfer",
      chargeId: "ch_3",
      sender: null,
    });
    expect(!r.ok && r.refusal.code).toBe("source_account_unknown");
  });

  it("locks a direct bank refund to the sending account", () => {
    const source: FundsSource = { rail: "direct_bank", sender: SENDER };
    expect(lockRefundDestination(source)).toEqual({
      ok: true,
      value: { via: "direct_bank", account: { sortCode: "200000", accountNumber: "55667788" } },
    });
    const other = lockRefundDestination(source, OTHER);
    expect(!other.ok && other.refusal.code).toBe("destination_not_source");
    const bad = lockRefundDestination(source, { sortCode: "12", accountNumber: "x" });
    expect(!bad.ok && bad.refusal.code).toBe("bad_account");
  });
});

describe("rule 3: direct bank refund needs two different staff", () => {
  const base = {
    idempotencyKey: "dbr:LAX-BID-CN-1:1",
    creditNoteReference: "LAX-BID-CN-1",
    refundablePence: 50_000,
    amountPence: 50_000,
    source: { rail: "direct_bank", sender: SENDER } as FundsSource,
    reason: "Buyer paid after the sale was cancelled",
    requestedBy: "staff-alice",
    at: "2026-11-19T10:00:00.000Z",
  };

  const T1 = "2026-11-19T11:00:00.000Z";
  const T2 = "2026-11-19T12:00:00.000Z";
  const T3 = "2026-11-20T09:00:00.000Z";
  const approval = (approverId: string, at = T1, refundablePence = 50_000) => ({
    approverId,
    at,
    refundablePence,
  });

  function requested(): DirectBankRefund {
    const r = requestDirectBankRefund(base);
    if (!r.ok) throw new Error(r.refusal.message);
    return r.value;
  }

  it("records the request with its locked account and an audit entry", () => {
    const r = requested();
    expect(r.status).toBe("requested");
    expect(r.account).toEqual({ sortCode: "200000", accountNumber: "55667788" });
    expect(r.audit).toEqual([
      { action: "requested", actorId: "staff-alice", at: "2026-11-19T10:00:00.000Z" },
    ]);
  });

  it.each([
    [{ amountPence: 50_001 }, "exceeds_refundable"],
    [{ amountPence: 99.5 }, "bad_amount"],
    [{ amountPence: 0 }, "bad_amount"],
    [{ reason: "short" }, "bad_reason"],
    [{ requestedAccount: OTHER }, "destination_not_source"],
    [
      { source: { rail: "stripe_bank_transfer", chargeId: "ch", sender: SENDER } },
      "not_direct_bank",
    ],
  ] as const)("refuses a bad request %#", (change, code) => {
    const r = requestDirectBankRefund({ ...base, ...(change as Partial<typeof base>) });
    expect(!r.ok && r.refusal.code).toBe(code);
  });

  it("is approved by a second, different staff member", () => {
    const approved = approveDirectBankRefund(requested(), approval("staff-bob"));
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    expect(approved.value).toMatchObject({ status: "approved", approvedBy: "staff-bob" });
    expect(approved.value.audit.map((e) => [e.action, e.actorId])).toEqual([
      ["requested", "staff-alice"],
      ["approved", "staff-bob"],
    ]);
  });

  it("refuses approval by the same person who asked, however the id is padded or cased", () => {
    for (const id of ["staff-alice", "  staff-alice ", "STAFF-ALICE"]) {
      const r = approveDirectBankRefund(requested(), approval(id));
      expect(!r.ok && r.refusal.code).toBe("approver_is_requester");
    }
  });

  it("treats a repeated approval as the same one and refuses a third person", () => {
    const first = approveDirectBankRefund(requested(), approval("staff-bob"));
    if (!first.ok) throw new Error("approval refused");
    expect(approveDirectBankRefund(first.value, approval("staff-bob", T2))).toEqual(first);
    const third = approveDirectBankRefund(first.value, approval("staff-carol", T2));
    expect(!third.ok && third.refusal.code).toBe("already_approved");
  });

  it("is recorded in the books against the credit note only once approved, and once", () => {
    const early = recordDirectBankRefundInBooks(requested(), {
      actorId: "staff-bob",
      paidOn: "2026-11-19",
      at: T2,
    });
    expect(!early.ok && early.refusal.code).toBe("not_approved");

    const approved = approveDirectBankRefund(requested(), approval("staff-bob"));
    if (!approved.ok) throw new Error("approval refused");
    const recorded = recordDirectBankRefundInBooks(approved.value, {
      actorId: "staff-bob",
      paidOn: "2026-11-19",
      at: T2,
    });
    expect(recorded.ok).toBe(true);
    if (!recorded.ok || recorded.value.status !== "recorded") return;
    expect(recorded.value.books).toEqual({
      creditNoteReference: "LAX-BID-CN-1",
      amountPence: 50_000,
      paidOn: "2026-11-19",
    });
    expect(
      recordDirectBankRefundInBooks(recorded.value, {
        actorId: "x",
        paidOn: "2026-11-20",
        at: T3,
      }),
    ).toEqual(recorded);
  });

  it("refuses approving two requests that together exceed the credit note", () => {
    const a = requestDirectBankRefund({
      ...base,
      idempotencyKey: "dbr:1",
      amountPence: 10_000,
      refundablePence: 10_000,
    });
    const b = requestDirectBankRefund({
      ...base,
      idempotencyKey: "dbr:2",
      amountPence: 10_000,
      refundablePence: 10_000,
    });
    if (!a.ok || !b.ok) throw new Error("request refused");
    // Approving the first under the credit note lock leaves nothing for the second.
    const first = approveDirectBankRefund(a.value, approval("staff-bob", T1, 10_000));
    expect(first.ok).toBe(true);
    const second = approveDirectBankRefund(b.value, approval("staff-bob", T2, 0));
    expect(!second.ok && second.refusal.code).toBe("exceeds_refundable");
  });

  it("refuses an approval above what is refundable now", () => {
    const r = approveDirectBankRefund(requested(), approval("staff-bob", T1, 49_999));
    expect(!r.ok && r.refusal.code).toBe("exceeds_refundable");
  });

  it.each(["2026-13-45", "2026-02-30", "2026-02-29", "2026-00-10", "2026-04-31", "19-11-2026", ""])(
    "refuses a paid-on day of %j",
    (paidOn) => {
      const approved = approveDirectBankRefund(requested(), approval("staff-bob"));
      if (!approved.ok) throw new Error("approval refused");
      const r = recordDirectBankRefundInBooks(approved.value, {
        actorId: "staff-bob",
        paidOn,
        at: T2,
      });
      expect(!r.ok && r.refusal.code).toBe("bad_date");
    },
  );

  it.each(["2028-02-29", "2000-02-29", "2026-12-31"])("accepts a paid-on day of %j", (paidOn) => {
    const approved = approveDirectBankRefund(requested(), approval("staff-bob"));
    if (!approved.ok) throw new Error("approval refused");
    const r = recordDirectBankRefundInBooks(approved.value, {
      actorId: "staff-bob",
      paidOn,
      at: T2,
    });
    expect(r.ok).toBe(true);
  });

  it.each([
    "2026-11-19T24:00:00Z",
    "2026-11-19T10:60:00Z",
    "2026-11-19T10:00:60Z",
    "2026-11-19T10:00:00+15:00",
    "2026-11-19T10:00:00-05:60",
    "2026-02-29T10:00:00Z",
  ])("refuses an approval time of %j", (at) => {
    const r = approveDirectBankRefund(requested(), approval("staff-bob", at));
    expect(!r.ok && r.refusal.code).toBe("bad_date");
  });

  it.each(["2028-02-29T23:59:59.999Z", "2026-11-19T10:00:00+14:00", "2026-11-19T10:00:00-05:30"])(
    "accepts an approval time of %j",
    (at) => {
      const r = approveDirectBankRefund(requested(), approval("staff-bob", at));
      expect(r.ok).toBe(true);
    },
  );

  it("refuses a time that is not an ISO 8601 instant", () => {
    const req = requestDirectBankRefund({ ...base, at: "yesterday" });
    expect(!req.ok && req.refusal.code).toBe("bad_date");
    const appr = approveDirectBankRefund(requested(), approval("staff-bob", "t1"));
    expect(!appr.ok && appr.refusal.code).toBe("bad_date");
    const approved = approveDirectBankRefund(requested(), approval("staff-bob"));
    if (!approved.ok) throw new Error("approval refused");
    const rec = recordDirectBankRefundInBooks(approved.value, {
      actorId: "staff-bob",
      paidOn: "2026-11-19",
      at: "2026-11-19T25:00:00Z",
    });
    expect(!rec.ok && rec.refusal.code).toBe("bad_date");
  });
});
