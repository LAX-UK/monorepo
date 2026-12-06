import type { BidPayoutFacts } from "@auction/accounting-domain";
import { describe, expect, it, vi } from "vitest";
import {
  ACCOUNTING_EVENT_ROUTES,
  AccountingBooksViewMissingError,
  AccountingEventPayloadError,
  type AccountingFactsReaders,
  AccountingPayoutBillCancelledError,
  AccountingPayoutFiguresChangedError,
  type BooksView,
} from "./accounting-event-routes.js";

const PAYOUT_ID = "0b3f5a52-4d3a-4f55-9d52-2d6a0e2f0a11";
const SELLER_ID = "7c1a2f4e-3b2a-4a77-8c1d-5d2e8a9b0c22";
const route = ACCOUNTING_EVENT_ROUTES["payout.bill_due"];
if (!route) throw new Error("payout.bill_due is not routed");

const facts: BidPayoutFacts = {
  payoutId: PAYOUT_ID,
  seller: { id: SELLER_ID, name: "Gallery (fixture)" },
  billVersion: 1,
  billedOn: "2040-01-01",
  grossPence: 12_000,
  platformFeePence: 2_000,
  stripeFeePence: 0,
  netPence: 10_000,
  sales: [
    {
      lotId: "lot-1",
      paymentId: "pay-1",
      hammerPence: 12_000,
      commissionPence: 1_667,
      commissionVatTreatment: "standard",
      commissionVatPence: 333,
      sellerNetPence: 10_000,
    },
  ],
  otherLines: 0,
  paid: null,
};

const event = (payload: unknown) => ({
  id: 1,
  eventType: "payout.bill_due",
  aggregateId: PAYOUT_ID,
  payload,
});
const payload = {
  legalEntityId: SELLER_ID,
  netAmount: "100.00",
  currency: "GBP",
  status: "in_transit",
};

function readers(
  options: {
    standing?: "live" | "cancelled" | "absent";
    read?: "ready" | "not_final";
    version?: number;
  } = {},
) {
  const documentStanding = vi.fn(async () => options.standing ?? "absent");
  const bidPayoutOnceFinal = vi.fn(async () =>
    options.read === "not_final"
      ? ({ status: "skip", reason: "payout_not_final" } as const)
      : ({ status: "ready", facts } as const),
  );
  const billVersionOf = vi.fn(async () => options.version ?? 1);
  const books = { documentStanding } as unknown as BooksView;
  const value: AccountingFactsReaders = {
    bid: {} as never,
    shop: {} as never,
    payouts: { bidPayoutOnceFinal, billVersionOf } as never,
    books,
  };
  return { value, documentStanding, bidPayoutOnceFinal };
}

describe("payout.bill_due route", () => {
  it("projects the payout's bill from its stored rows once they are final", async () => {
    const { value } = readers();
    const outcome = await route.project(value, event(payload));
    expect(outcome.status).toBe("ready");
    if (outcome.status !== "ready" || !outcome.projection.ok) throw new Error("not projected");
    expect(outcome.projection.value.documents.map((d) => d.kind)).toEqual(["contact", "bill"]);
  });

  it("looks the bill up by the payout's own reference and reads nothing when it is held", async () => {
    const { value, documentStanding, bidPayoutOnceFinal } = readers({ standing: "live" });
    await expect(route.project(value, event(payload))).resolves.toEqual({
      status: "skip",
      reason: "payout_bill_already_raised",
    });
    expect(documentStanding).toHaveBeenCalledWith(`LAX-BID-BILL-${PAYOUT_ID}`);
    expect(bidPayoutOnceFinal).not.toHaveBeenCalled();
  });

  it("looks a payout billed again up under its own version, so the cancelled first bill is not asked about", async () => {
    const { value, documentStanding } = readers({ version: 2 });
    await route.project(value, event(payload));
    expect(documentStanding).toHaveBeenCalledWith(`LAX-BID-BILL-${PAYOUT_ID}-2`);
    expect(documentStanding).not.toHaveBeenCalledWith(`LAX-BID-BILL-${PAYOUT_ID}`);
  });

  it("attaches a payment to the version's bill, and refuses only when that bill is cancelled", async () => {
    const paid = ACCOUNTING_EVENT_ROUTES["payout.paid"];
    if (!paid) throw new Error("payout.paid is not routed");
    const { value, documentStanding } = readers({ version: 2, standing: "cancelled" });
    await expect(paid.project(value, event({}))).rejects.toBeInstanceOf(
      AccountingPayoutBillCancelledError,
    );
    expect(documentStanding).toHaveBeenCalledWith(`LAX-BID-BILL-${PAYOUT_ID}-2`);
  });

  it("refuses, for a person, a bill that was cancelled in the books, and reads nothing", async () => {
    const { value, bidPayoutOnceFinal } = readers({ standing: "cancelled" });
    await expect(route.project(value, event(payload))).rejects.toBeInstanceOf(
      AccountingPayoutBillCancelledError,
    );
    expect(bidPayoutOnceFinal).not.toHaveBeenCalled();
  });

  it("does not attach a payout's payment to a cancelled bill", async () => {
    const { value } = readers({ standing: "cancelled" });
    const paid = ACCOUNTING_EVENT_ROUTES["payout.paid"];
    if (!paid) throw new Error("payout.paid is not routed");
    await expect(paid.project(value, event({}))).rejects.toMatchObject({
      code: "payout_bill_cancelled",
      retryable: false,
    });
  });

  it("skips a payout whose figures are not final", async () => {
    const { value } = readers({ read: "not_final" });
    await expect(route.project(value, event(payload))).resolves.toEqual({
      status: "skip",
      reason: "payout_not_final",
    });
  });

  it("refuses a stored net that is not the one the event named", async () => {
    const { value } = readers();
    await expect(
      route.project(value, event({ ...payload, netAmount: "100.01" })),
    ).rejects.toBeInstanceOf(AccountingPayoutFiguresChangedError);
  });

  it("refuses an event that is not what its contract says", async () => {
    const { value } = readers();
    await expect(route.project(value, event({ netAmount: "100.00" }))).rejects.toBeInstanceOf(
      AccountingEventPayloadError,
    );
  });

  it("skips when the payout flows are not wired, and fails when the books view is missing", async () => {
    const { value } = readers();
    const { payouts: _payouts, ...withoutPayouts } = value;
    const { books: _books, ...withoutBooks } = value;
    await expect(route.project(withoutPayouts, event(payload))).resolves.toEqual({
      status: "skip",
      reason: "payout_facts_not_wired",
    });
    await expect(route.project(withoutBooks, event(payload))).rejects.toBeInstanceOf(
      AccountingBooksViewMissingError,
    );
  });

  it("does not route a payout's creation to the books", () => {
    expect(ACCOUNTING_EVENT_ROUTES["payout.settlement_created"]).toBeUndefined();
  });
});
