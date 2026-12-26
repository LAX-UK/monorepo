import type { Database } from "@auction/db";
import { describe, expect, it, vi } from "vitest";
import {
  type PayoutReducedEffects,
  notifySellerPayoutReduced,
} from "./notify-seller-payout-reduced.js";

/** A db whose select resolves to the given rows. */
function fakeDb(rows: unknown[]): Database {
  const q: Record<string, unknown> = {};
  for (const m of ["from", "innerJoin", "where"]) q[m] = () => q;
  q.limit = () => Promise.resolve(rows);
  return { select: () => q } as unknown as Database;
}

function effects() {
  const queuePayoutReducedSeller = vi.fn(async () => {});
  const tx = {
    session: {},
    notifications: { queuePayoutReducedSeller },
  } as unknown as PayoutReducedEffects;
  return { tx, queuePayoutReducedSeller };
}

const input = {
  payoutId: "3f9a12c0-0000-4000-8000-000000000001",
  reviewKey: "adjustment-1",
  artistPence: 6_000,
  accountOrigin: "https://account.lax.example/",
  now: new Date("2026-12-10T12:00:00Z"),
};

const payout = {
  status: "pending_refund_period",
  netPence: 34_000,
  payoutDueAt: new Date("2026-12-18T00:00:00Z"),
  cancellationPeriodEndsAt: new Date("2026-12-14T00:00:00Z"),
  sellerIdentitySubjectId: "artist-subject",
  artworkTitle: "Harbour Print",
  editionNumber: 12,
  proofNumber: null,
};

describe("notifySellerPayoutReduced", () => {
  it("queues one email per review, with the new payout and the day it can be paid", async () => {
    const { tx, queuePayoutReducedSeller } = effects();
    await notifySellerPayoutReduced(fakeDb([payout]), tx, input);
    expect(queuePayoutReducedSeller).toHaveBeenCalledTimes(1);
    expect(queuePayoutReducedSeller).toHaveBeenCalledWith(tx.session, {
      idempotencyKey: "payout-reduced-seller:adjustment-1",
      sellerIdentitySubjectId: "artist-subject",
      artworkTitle: "Harbour Print",
      editionLabel: "Edition 12",
      refundedPence: 6_000,
      payoutNowPence: 34_000,
      payableOn: "Fri 18 Dec",
      payoutUrl: `https://account.lax.example/account/selling/payouts#payout-${input.payoutId}`,
    });
  });

  it("promises no date while delivery has not been recorded", async () => {
    const { tx, queuePayoutReducedSeller } = effects();
    await notifySellerPayoutReduced(
      fakeDb([{ ...payout, cancellationPeriodEndsAt: null }]),
      tx,
      input,
    );
    expect(queuePayoutReducedSeller).toHaveBeenCalledWith(
      tx.session,
      expect.objectContaining({ payableOn: null }),
    );
  });

  it("tells a seller whose payout was cancelled that nothing will be paid, with no date", async () => {
    const { tx, queuePayoutReducedSeller } = effects();
    await notifySellerPayoutReduced(fakeDb([{ ...payout, status: "cancelled", netPence: 0 }]), tx, {
      ...input,
      artistPence: 40_000,
    });
    expect(queuePayoutReducedSeller).toHaveBeenCalledWith(
      tx.session,
      expect.objectContaining({ payoutNowPence: 0, refundedPence: 40_000, payableOn: null }),
    );
  });

  it("sends nothing when lax bears the whole refund", async () => {
    const { tx, queuePayoutReducedSeller } = effects();
    await notifySellerPayoutReduced(fakeDb([payout]), tx, { ...input, artistPence: 0 });
    expect(queuePayoutReducedSeller).not.toHaveBeenCalled();
  });

  it("sends nothing to a seller without a sign-in", async () => {
    const { tx, queuePayoutReducedSeller } = effects();
    await notifySellerPayoutReduced(
      fakeDb([{ ...payout, sellerIdentitySubjectId: null }]),
      tx,
      input,
    );
    await notifySellerPayoutReduced(fakeDb([]), tx, input);
    expect(queuePayoutReducedSeller).not.toHaveBeenCalled();
  });

  it("sends nothing about a payout already paid: the amount owed back is recovered by hand (D12)", async () => {
    const { tx, queuePayoutReducedSeller } = effects();
    await notifySellerPayoutReduced(fakeDb([{ ...payout, status: "paid" }]), tx, input);
    expect(queuePayoutReducedSeller).not.toHaveBeenCalled();
  });
});
