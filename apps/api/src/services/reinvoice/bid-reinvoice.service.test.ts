import { type ReinvoiceFacts, reinvoiceRefusalMessage } from "@auction/accounting-domain";
import type { ReinvoiceOutcome, ReinvoiceView } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { ReofferError } from "../reoffer/reoffer-errors.js";
import { type BidReinvoiceDeps, BidReinvoiceService } from "./bid-reinvoice.service.js";

const INVOICE = "6f0b52f2-6e0a-4f58-9bd9-1f6c1a1f7a10";
const NEW_INVOICE = "0c2a8a52-3f58-4c9c-8d3a-3b0f3d2f4b11";
const LOT = "9d8c2f4e-1111-4a4a-9a9a-0b0b0b0b0b0b";

const finance = { userId: "staff-1", role: "staff" as const, staffRoles: ["finance" as const] };
const salesManager = {
  userId: "staff-2",
  role: "staff" as const,
  staffRoles: ["sales_manager" as const],
};

const readyFacts: ReinvoiceFacts = {
  invoice: { id: INVOICE, cancelled: true, totalPence: 120_000 },
  creditedPence: 120_000,
  followedByInvoiceId: null,
  lot: "free",
};

const LATE = {
  payer: { buyerId: "buyer-1", buyerLegalEntityId: "ent-buyer" },
  amountPence: 120_000,
  stripePaymentIntentId: "pi_late",
  stripeChargeId: "ch_late",
};

function view(
  over: Partial<ReinvoiceView> = {},
  facts: Partial<ReinvoiceFacts> = {},
): ReinvoiceView {
  return {
    facts: { ...readyFacts, ...facts },
    lotId: LOT,
    lotTitle: "Harbour at dusk",
    buyerLegalEntityId: "ent-buyer",
    buyerAccountName: "Collector Ltd",
    creditedInvoiceNumber: "INV-0042",
    latestDefault: true,
    lateMoney: null,
    paymentRefusal: null,
    lateMoneyRefusal: null,
    followedBy: null,
    ...over,
  };
}

function setup(
  read: ReinvoiceView | null = view(),
  over: Partial<BidReinvoiceDeps> = {},
  outcome: ReinvoiceOutcome = {
    kind: "raised",
    newInvoiceId: NEW_INVOICE,
    paymentId: "pay-new",
    lotId: LOT,
    totalPence: 120_000,
  },
) {
  const reinvoice = vi.fn().mockResolvedValue(outcome);
  const deps: BidReinvoiceDeps = {
    reader: { read: vi.fn().mockResolvedValue(read) },
    repository: { reinvoice },
    settings: {
      read: vi
        .fn()
        .mockResolvedValue({ ok: true, value: { bid: { xero: "off", books: "test_org" } } }),
    } as never,
    atg: { soldOnAtg: vi.fn().mockResolvedValue(false) },
    place: { check: vi.fn().mockResolvedValue({ ok: true }) },
    moneyPause: { assertNotPaused: vi.fn().mockResolvedValue(undefined) },
    captureGate: { captureBlock: vi.fn().mockResolvedValue(null) },
    chargeRefunds: { listChargeRefunds: vi.fn().mockResolvedValue([]) },
    now: () => new Date("2026-12-22T10:00:00Z"),
    ...over,
  };
  return { service: new BidReinvoiceService(deps), deps, reinvoice };
}

describe("BidReinvoiceService.status", () => {
  it("says available for a credited invoice on a free lot, with what the card shows", async () => {
    const { service, deps } = setup();
    const result = await service.status(finance, INVOICE);
    expect(result._unsafeUnwrap()).toEqual({
      state: "available",
      canAct: true,
      invoiceId: INVOICE,
      creditedInvoiceNumber: "INV-0042",
      lotTitle: "Harbour at dusk",
      buyerAccountName: "Collector Ltd",
      totalMinor: 120_000,
      lateMoneyMinor: null,
    });
    // Credit notes are counted in the mode Bid is aimed at.
    expect(deps.reader.read).toHaveBeenCalledWith(INVOICE, "test_org");
  });

  it("shows the card as not available for a payment the action would refuse, with the same words", async () => {
    // The card reads the same payment rule the action does (`view.paymentRefusal`): a refunded
    // payment with no standing blocked-capture refund is never offered as Available.
    const { service } = setup(view({ paymentRefusal: "payment_not_cancelled" }));
    expect((await service.status(finance, INVOICE))._unsafeUnwrap()).toMatchObject({
      state: "not_available",
      code: "payment_not_cancelled",
      reason: reinvoiceRefusalMessage("payment_not_cancelled"),
    });
  });

  it("gives someone without finance access the state only: no buyer, no money, no reason", async () => {
    const { service } = setup(view({ lateMoney: LATE }));
    expect((await service.status(salesManager, INVOICE))._unsafeUnwrap()).toEqual({
      state: "available",
      canAct: false,
      invoiceId: INVOICE,
    });
    const notAvailable = setup(view({ lateMoneyRefusal: { code: "late_money_part_refunded" } }));
    expect((await notAvailable.service.status(salesManager, INVOICE))._unsafeUnwrap()).toEqual({
      state: "not_available",
      canAct: false,
      invoiceId: INVOICE,
    });
    const refused = setup(view({}, { creditedPence: 0 }));
    expect((await refused.service.status(salesManager, INVOICE))._unsafeUnwrap()).toEqual({
      state: "not_available",
      canAct: false,
      invoiceId: INVOICE,
    });
  });

  it("tells someone without finance access which invoice follows, by its number only", async () => {
    const { service } = setup(
      view(
        { followedBy: { invoiceId: NEW_INVOICE, number: "INV-0043" } },
        { followedByInvoiceId: NEW_INVOICE },
      ),
    );
    expect((await service.status(salesManager, INVOICE))._unsafeUnwrap()).toEqual({
      state: "done",
      canAct: false,
      invoiceId: INVOICE,
      newInvoiceId: NEW_INVOICE,
      newInvoiceNumber: "INV-0043",
    });
  });

  it("says not available, with the reason in words, until the credit note is issued", async () => {
    const { service } = setup(view({}, { creditedPence: 0 }));
    const result = (await service.status(finance, INVOICE))._unsafeUnwrap();
    expect(result).toMatchObject({
      state: "not_available",
      code: "not_credited",
      reason: "The credit note for this invoice has not been issued yet.",
    });
  });

  it("says what the buyer has already paid, which the new invoice takes", async () => {
    const { service } = setup(
      view({
        lateMoney: LATE,
      }),
    );
    expect((await service.status(finance, INVOICE))._unsafeUnwrap()).toMatchObject({
      state: "available",
      lateMoneyMinor: 120_000,
    });
  });

  it("is not available while the money is on hold, asking the capture gate for its payer", async () => {
    const captureBlock = vi.fn().mockResolvedValue({ kind: "held", reason: "aml_hold" });
    const { service } = setup(view({ lateMoney: LATE }), { captureGate: { captureBlock } });
    expect((await service.status(finance, INVOICE))._unsafeUnwrap()).toMatchObject({
      state: "not_available",
      code: "late_money_held",
      reason: "This money is on hold. Clear the hold before re-invoicing.",
    });
    expect(captureBlock).toHaveBeenCalledWith({
      payerUserId: "buyer-1",
      buyerLegalEntityId: "ent-buyer",
      alsoUserIds: ["buyer-1"],
    });
  });

  it("says an account that cannot take payments in its own words, not as a hold", async () => {
    const captureBlock = vi
      .fn()
      .mockResolvedValue({ kind: "refused", reason: "organisation_closed" });
    const { service } = setup(view({ lateMoney: LATE }), { captureGate: { captureBlock } });
    expect((await service.status(finance, INVOICE))._unsafeUnwrap()).toMatchObject({
      state: "not_available",
      code: "late_money_account_blocked",
      reason: "This buyer's account cannot take payments. Refund the money from the payments page.",
    });
  });

  it("does not ask the gate when no money arrived", async () => {
    const captureBlock = vi.fn().mockResolvedValue(null);
    const { service } = setup(view(), { captureGate: { captureBlock } });
    await service.status(finance, INVOICE);
    expect(captureBlock).not.toHaveBeenCalled();
  });

  it("is not available for an earlier default's invoice", async () => {
    const { service } = setup(view({ latestDefault: false }));
    expect((await service.status(finance, INVOICE))._unsafeUnwrap()).toMatchObject({
      state: "not_available",
      code: "not_latest_default",
    });
  });

  it.each([
    [
      "late_money_overpaid",
      "The money that arrived is more than the invoice. Refund it from the payments page; it is not applied to a new invoice.",
    ],
    [
      "late_money_refund_pending",
      "A refund of this money is still pending. Wait until the refund has gone through.",
    ],
    [
      "late_money_refunded",
      "This money was refunded. Re-invoice once the refund shows as complete.",
    ],
    [
      "late_money_part_refunded",
      "Some of this money was refunded. Refund the rest from the payments page, then re-invoice.",
    ],
  ] as const)(
    "is not available while late money cannot be applied (%s), and says why",
    async (code, reason) => {
      const { service } = setup(view({ lateMoneyRefusal: { code } }));
      expect((await service.status(finance, INVOICE))._unsafeUnwrap()).toMatchObject({
        state: "not_available",
        code,
        reason,
      });
    },
  );

  it("says done, with the new invoice, once one follows", async () => {
    const { service } = setup(
      view(
        { followedBy: { invoiceId: NEW_INVOICE, number: "INV-0043" } },
        { followedByInvoiceId: NEW_INVOICE },
      ),
    );
    const result = (await service.status(finance, INVOICE))._unsafeUnwrap();
    expect(result).toMatchObject({
      state: "done",
      newInvoiceId: NEW_INVOICE,
      newInvoiceNumber: "INV-0043",
    });
  });

  it.each([
    ["sold elsewhere", { atg: { soldOnAtg: vi.fn().mockResolvedValue(true) } }, "sold_on_atg"],
    [
      "the register has it elsewhere",
      { place: { check: vi.fn().mockResolvedValue({ ok: false, message: "Offered elsewhere." }) } },
      "artwork_offered_elsewhere",
    ],
    [
      "money is paused",
      {
        moneyPause: {
          assertNotPaused: vi.fn().mockRejectedValue(new ReofferError("money_paused", "Paused.")),
        },
      },
      "money_paused",
    ],
  ] as const)("is not available when %s", async (_name, over, code) => {
    const { service } = setup(view(), over as Partial<BidReinvoiceDeps>);
    expect((await service.status(finance, INVOICE))._unsafeUnwrap()).toMatchObject({
      state: "not_available",
      code,
    });
  });

  it("answers 404 for an invoice that does not exist", async () => {
    const { service } = setup(null);
    expect((await service.status(finance, INVOICE))._unsafeUnwrapErr()).toMatchObject({
      status: 404,
    });
  });
});

describe("BidReinvoiceService.reinvoice", () => {
  it("hands the repository the hold check, which asks the capture gate for the payer and fails closed", async () => {
    const captureBlock = vi
      .fn()
      .mockResolvedValueOnce({ kind: "held", reason: "aml_hold" })
      .mockResolvedValueOnce({ kind: "refused", reason: "organisation_closed" })
      .mockResolvedValueOnce({ kind: "held", reason: "identity_verification_required" })
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error("hold store unreadable"));
    const { service, reinvoice } = setup(view(), { captureGate: { captureBlock } });
    await service.reinvoice(finance, INVOICE, { reason: "Paid" });
    const { lateMoneyBlock } = reinvoice.mock.calls[0]?.[0] as {
      lateMoneyBlock: (p: typeof LATE.payer) => Promise<"hold" | "account" | null>;
    };
    expect(await lateMoneyBlock(LATE.payer)).toBe("hold");
    expect(await lateMoneyBlock(LATE.payer)).toBe("account");
    expect(await lateMoneyBlock(LATE.payer)).toBe("account");
    expect(await lateMoneyBlock(LATE.payer)).toBeNull();
    await expect(lateMoneyBlock(LATE.payer)).rejects.toThrow("hold store unreadable");
  });

  describe("money Stripe shows refunded, read before the transaction", () => {
    const refund = (status: string, amountPence: number) => ({
      id: `re_${status}_${amountPence}`,
      chargeId: "ch_late",
      amountPence,
      status,
      paymentId: null,
      deliveryQuoteId: null,
      createdSeconds: 1,
    });

    it.each([
      [
        "a pending refund",
        [refund("pending", 120_000)],
        "late_money_refund_pending",
        /Wait until the refund has gone through/,
      ],
      [
        "a part refund",
        [refund("succeeded", 50_000)],
        "late_money_part_refunded",
        /Refund the rest from the payments page/,
      ],
      [
        "a whole refund",
        [refund("succeeded", 120_000)],
        "late_money_refunded",
        /This money was refunded/,
      ],
    ] as const)("refuses %s, with nothing written", async (_name, refunds, code, words) => {
      const listChargeRefunds = vi.fn().mockResolvedValue(refunds);
      const { service, reinvoice } = setup(view({ lateMoney: LATE }), {
        chargeRefunds: { listChargeRefunds },
      });
      const error = (
        await service.reinvoice(finance, INVOICE, { reason: "Paid" })
      )._unsafeUnwrapErr();
      expect(error).toMatchObject({ status: 409, code });
      expect(error.message).toMatch(words);
      expect(listChargeRefunds).toHaveBeenCalledWith("ch_late");
      expect(reinvoice).not.toHaveBeenCalled();
    });

    it("goes on when every refund failed or was cancelled, and asks Stripe only when money arrived", async () => {
      const listChargeRefunds = vi
        .fn()
        .mockResolvedValue([refund("failed", 120_000), refund("canceled", 120_000)]);
      const paid = setup(view({ lateMoney: LATE }), { chargeRefunds: { listChargeRefunds } });
      expect((await paid.service.reinvoice(finance, INVOICE, { reason: "Paid" })).isOk()).toBe(
        true,
      );
      expect(paid.reinvoice).toHaveBeenCalledTimes(1);

      const unpaid = setup(view(), { chargeRefunds: { listChargeRefunds: vi.fn() } });
      await unpaid.service.reinvoice(finance, INVOICE, { reason: "Paid" });
      expect(unpaid.deps.chargeRefunds.listChargeRefunds).not.toHaveBeenCalled();
    });
  });

  it("puts the words for a refusal from the repository from its code, in one place", async () => {
    const { service } = setup(view(), {}, { kind: "refused", code: "late_money_held" });
    expect(
      (await service.reinvoice(finance, INVOICE, { reason: "Paid" }))._unsafeUnwrapErr(),
    ).toMatchObject({
      status: 409,
      code: "late_money_held",
      message: "This money is on hold. Clear the hold before re-invoicing.",
    });
  });

  it("raises the new invoice for finance, with the reason, the mode and a seven day due date", async () => {
    const { service, reinvoice } = setup();
    const result = await service.reinvoice(finance, INVOICE, {
      reason: "  Paid by bank transfer  ",
    });
    expect(result._unsafeUnwrap()).toEqual({
      newInvoiceId: NEW_INVOICE,
      lotId: LOT,
      totalMinor: 120_000,
      paid: false,
    });
    expect(reinvoice).toHaveBeenCalledTimes(1);
    expect(reinvoice.mock.calls[0]?.[0]).toMatchObject({
      creditedInvoiceId: INVOICE,
      actorUserId: "staff-1",
      reason: "Paid by bank transfer",
      booksMode: "test_org",
      raisedAt: new Date("2026-12-22T10:00:00Z"),
    });
    expect(reinvoice.mock.calls[0]?.[0].dueAt.getTime()).toBeGreaterThan(
      new Date("2026-12-28T00:00:00Z").getTime(),
    );
  });

  it("runs the capture's follow-ups once the transaction has committed, and says the invoice is paid", async () => {
    const afterCommit = vi.fn().mockResolvedValue(undefined);
    const { service } = setup(
      view(),
      {},
      {
        kind: "raised",
        newInvoiceId: NEW_INVOICE,
        paymentId: "pay-new",
        lotId: LOT,
        totalPence: 120_000,
        afterCommit,
      },
    );
    const result = await service.reinvoice(finance, INVOICE, { reason: "Paid late" });
    expect(result._unsafeUnwrap()).toMatchObject({ newInvoiceId: NEW_INVOICE, paid: true });
    expect(afterCommit).toHaveBeenCalledTimes(1);
  });

  it("does not undo the invoice when a follow-up after the capture fails", async () => {
    const afterCommit = vi.fn().mockRejectedValue(new Error("receipt failed"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { service } = setup(
      view(),
      {},
      {
        kind: "raised",
        newInvoiceId: NEW_INVOICE,
        paymentId: "pay-new",
        lotId: LOT,
        totalPence: 120_000,
        afterCommit,
      },
    );
    const result = await service.reinvoice(finance, INVOICE, { reason: "Paid late" });
    expect(result._unsafeUnwrap()).toMatchObject({ newInvoiceId: NEW_INVOICE, paid: true });
  });

  it("asks the money pause about the lot, naming the invoice, not a re-offer", async () => {
    const { service, deps } = setup();
    await service.reinvoice(finance, INVOICE, { reason: "Paid" });
    expect(deps.moneyPause.assertNotPaused).toHaveBeenCalledWith("reinvoice", {
      lotId: LOT,
      invoiceId: INVOICE,
    });
  });

  it("refuses anyone without finance write access, before reading or writing anything", async () => {
    const { service, deps, reinvoice } = setup();
    const result = await service.reinvoice(salesManager, INVOICE, { reason: "Paid" });
    expect(result._unsafeUnwrapErr()).toMatchObject({ status: 403 });
    expect(deps.reader.read).not.toHaveBeenCalled();
    expect(reinvoice).not.toHaveBeenCalled();
  });

  it("refuses a blank reason", async () => {
    const { service, reinvoice } = setup();
    expect(
      (await service.reinvoice(finance, INVOICE, { reason: "   " }))._unsafeUnwrapErr(),
    ).toMatchObject({
      status: 422,
    });
    expect(reinvoice).not.toHaveBeenCalled();
  });

  it("refuses without writing when the lot's artwork may not be sold again", async () => {
    const { service, reinvoice } = setup(view(), {
      atg: { soldOnAtg: vi.fn().mockResolvedValue(true) },
    });
    const error = (
      await service.reinvoice(finance, INVOICE, { reason: "Paid" })
    )._unsafeUnwrapErr();
    expect(error).toMatchObject({ status: 409, code: "sold_on_atg" });
    expect(reinvoice).not.toHaveBeenCalled();
  });

  it("passes the repository's refusal on with its code and words (not credited, already followed)", async () => {
    const refused = setup(
      view(),
      {},
      {
        kind: "refused",
        code: "already_followed",
        detail: "A new invoice has already been raised for this sale.",
      },
    );
    const error = (
      await refused.service.reinvoice(finance, INVOICE, { reason: "Paid" })
    )._unsafeUnwrapErr();
    expect(error).toMatchObject({
      status: 409,
      code: "already_followed",
      message: "A new invoice has already been raised for this sale.",
    });
  });

  it("answers 404 for an invoice that does not exist", async () => {
    const { service } = setup(null);
    expect(
      (await service.reinvoice(finance, INVOICE, { reason: "Paid" }))._unsafeUnwrapErr(),
    ).toMatchObject({
      status: 404,
    });
  });
});
