import type { DocumentRecord } from "@auction/accounting-domain";
import { type UnappliedMoney, unappliedMoneyDedupeKey } from "@auction/domain";
import { describe, expect, it, vi } from "vitest";
import { classifyDeliveryError } from "../../lib/delivery-retry.js";
import { InMemoryAccountingStore } from "../../testing/in-memory-accounting-store.js";
import {
  AccountingProjection,
  type AccountingProjectionDeps,
} from "./accounting-projection.service.js";

const PAYOUT_ID = "0b3f5a52-4d3a-4f55-9d52-2d6a0e2f0a11";
const SELLER_ID = "7c1a2f4e-3b2a-4a77-8c1d-5d2e8a9b0c22";
const BPAY = `LAX-BID-BPAY-${PAYOUT_ID}`;

const core = { kind: "bill_payment", reference: BPAY, attempts: 1 } as const;
const BOOKED: DocumentRecord = {
  ...core,
  status: "issued",
  issued: { number: "BP-1", providerId: "1", pdfRef: null },
};
const QUEUED: DocumentRecord = { ...core, status: "pending" };
const PARKED: DocumentRecord = {
  ...core,
  status: "needs_review",
  lookup: "clear",
  issued: null,
  mismatch: null,
  reason: "accounting_parked_seller_payout_treatment",
};

const EVENTS = [
  [
    "payout.reversed",
    { legalEntityId: SELLER_ID, reason: "made in error", via: "admin_manual" },
    { reason: "books_payout_reversed", amountCents: 104_048, stripeTransferId: "tr_payout" },
  ],
  [
    "payout.disbursement_reversed",
    { legalEntityId: SELLER_ID, stripeTransferId: "tr_part", amountMinor: 2_500 },
    { reason: "books_payout_transfer_reversed", amountCents: 2_500, stripeTransferId: "tr_part" },
  ],
  [
    "payout.recovery_recorded",
    { legalEntityId: SELLER_ID, via: "money_received", amountMinor: 900 },
    { reason: "books_payout_money_recovered", amountCents: 900, stripeTransferId: null },
  ],
] as const;

function setup(record: DocumentRecord | null, books: "off" | "dry_run" = "dry_run") {
  const store = new InMemoryAccountingStore();
  store.setBooks(books);
  const register = vi.spyOn(store, "register");
  const opened: UnappliedMoney[] = [];
  const paidPayouts = vi.fn(async () => [
    { payoutId: PAYOUT_ID, billVersion: 1, stripeTransferId: "tr_payout" },
  ]);
  const transitions = vi.fn();
  const deps: AccountingProjectionDeps = {
    facts: {} as never,
    payoutFacts: { paidPayouts } as never,
    settings: store,
    registry: store,
    books: {
      lookup: {
        findByReference: async (_product: string, reference: string) => ({
          ok: true,
          value: record && reference === BPAY ? { record, totals: { grossPence: 104_048 } } : null,
        }),
      } as never,
      creditNotes: {} as never,
      transitions: { apply: transitions },
    },
    tasks: {
      open: async (money) => {
        opened.push(money);
      },
    },
  };
  return { projection: new AccountingProjection(deps), opened, register, transitions, paidPayouts };
}

const event = (eventType: string, payload: unknown, id = 41) => ({
  id,
  eventType,
  aggregateId: PAYOUT_ID,
  payload,
});

describe("payout money returned and the books", () => {
  it("reads all three events", () => {
    const types = setup(null).projection.eventTypes();
    for (const [type] of EVENTS) expect(types).toContain(type);
    expect(types).not.toContain("payout.transfer_reversed");
  });

  it.each(EVENTS)(
    "%s after the payment is booked: one finance task, no document",
    async (type, payload, expected) => {
      const s = setup(BOOKED);
      expect(await s.projection.project(event(type, payload))).toMatchObject({
        outcome: "projected",
        created: 0,
        tasks: 1,
      });
      expect(s.opened).toEqual([
        expect.objectContaining({
          ...expected,
          payoutId: PAYOUT_ID,
          payoutSellerLegalEntityId: SELLER_ID,
          accountingReference: BPAY,
          currency: "GBP",
        }),
      ]);
      expect(s.register).not.toHaveBeenCalled();
      expect(s.transitions).not.toHaveBeenCalled();
    },
  );

  it.each(EVENTS)("%s before any payment is booked changes nothing", async (type, payload) => {
    for (const record of [null, PARKED]) {
      const s = setup(record);
      const outcome = await s.projection.project(event(type, payload));
      expect(outcome).not.toHaveProperty("tasks");
      expect(s.opened).toEqual([]);
      expect(s.register).not.toHaveBeenCalled();
    }
  });

  it.each(EVENTS)(
    "%s while the payment is on its way waits, without using up attempts",
    async (type, payload) => {
      const s = setup(QUEUED);
      const error = await s.projection.project(event(type, payload)).then(
        () => null,
        (e: unknown) => e,
      );
      expect(error).toMatchObject({ code: "payment_in_flight", waiting: true });
      expect(classifyDeliveryError(error)).toBe("retryable");
      expect(s.opened).toEqual([]);
    },
  );

  it("keys the task by the event, so a replay is the same task and a second part is another", async () => {
    const s = setup(BOOKED);
    const [type, payload] = EVENTS[1];
    await s.projection.project(event(type, payload, 41));
    await s.projection.project(event(type, payload, 41));
    await s.projection.project(event(type, payload, 42));
    expect(s.opened.map(unappliedMoneyDedupeKey)).toEqual([
      "books_payout_transfer_reversed:payout_return:41",
      "books_payout_transfer_reversed:payout_return:41",
      "books_payout_transfer_reversed:payout_return:42",
    ]);
  });

  it("leaves a reversal's recovery to the transfer reversal's own event", async () => {
    const s = setup(BOOKED);
    const outcome = await s.projection.project(
      event("payout.recovery_recorded", {
        legalEntityId: SELLER_ID,
        via: "stripe_reversal",
        amountMinor: 900,
      }),
    );
    expect(outcome).toEqual({ outcome: "skipped", reason: "told_by_the_transfer_reversal" });
    expect(s.opened).toEqual([]);
  });

  it("does nothing while Books is not aimed at Bid", async () => {
    const s = setup(BOOKED, "off");
    const [type, payload] = EVENTS[0];
    expect(await s.projection.project(event(type, payload))).toEqual({
      outcome: "skipped",
      reason: "books_not_selected",
    });
    expect(s.paidPayouts).not.toHaveBeenCalled();
  });
});
