import type { Database } from "@auction/db";
import type { IBidRepository } from "@auction/persistence/interfaces";
import type { Bid, Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { LotEndedSellerNoticeStager } from "../lot-ended-seller-notice.stager.js";
import { NotificationFactory } from "../notification-factory.js";
import type { INotificationOutboxService } from "../ports.js";
import { BidCriticalNotificationStager } from "./bid-critical-notification.stager.js";

const LOT_ID = "9b7d0a52-1f43-4b7a-8a55-0c2f6e1d3a90";
const PREV_WINNER = "4a1f0c2e-5b6d-4e7f-8a9b-0c1d2e3f4a5b";
const NEW_BIDDER = "6c2d1e3f-7a8b-4c9d-8e0f-1a2b3c4d5e6f";

const SELLER_ENTITY = "5e7a1c3d-2b4f-4a6e-9c8d-7f6e5d4c3b2a";
const SELLER = "0d1e2f3a-4b5c-4d6e-8f7a-8b9c0d1e2f3a";
const lotRow = {
  id: LOT_ID,
  title: "Blue Vase",
  currentPrice: "900.00",
  saleId: null,
  sellerLegalEntityId: SELLER_ENTITY,
} as Lot;
const created = {
  id: "8e4f3a5b-9c0d-4e1f-8a2b-3c4d5e6f7a8b",
  amount: "1000.00",
  placedByUserId: NEW_BIDDER,
} as Bid;

function run(endedEarly: boolean) {
  const stageDispatch = vi.fn<INotificationOutboxService["stageDispatch"]>(async () => undefined);
  const stager = new BidCriticalNotificationStager(
    { stageDispatch },
    new NotificationFactory(),
    null,
    new LotEndedSellerNoticeStager(
      { listSellerNoticeUserIds: async (entityId) => (entityId === SELLER_ENTITY ? [SELLER] : []) },
      new NotificationFactory(),
    ),
  );
  return {
    stageDispatch,
    done: stager.stageInTransaction({
      lotId: LOT_ID,
      lotRow,
      created,
      prevWinnerId: PREV_WINNER,
      prevWinnerLegalEntityId: "org-prev",
      endedEarly,
      bids: {
        listDistinctBidderAccounts: async () => [
          { userId: PREV_WINNER, legalEntityId: "org-prev" },
          { userId: NEW_BIDDER, legalEntityId: "personal-new" },
        ],
      } as unknown as IBidRepository,
      tx: {} as Database,
    }),
  };
}

describe("BidCriticalNotificationStager amounts", () => {
  it("stages the outbid notice with the new high bid as structured metadata", async () => {
    const { stageDispatch, done } = run(false);
    await done;
    const outbid = stageDispatch.mock.calls[0]?.[0];
    expect(outbid?.userId).toBe(PREV_WINNER);
    expect(outbid?.payload.meta?.bidAmount).toBe("1000.00");
    // The outbid notice belongs to the account the outbid bid was placed for.
    expect(outbid?.payload.legalEntityId).toBe("org-prev");
  });

  it("stages the won notice with the winning bid when the lot closes early", async () => {
    const { stageDispatch, done } = run(true);
    await done;
    const won = stageDispatch.mock.calls
      .map(([input]) => input)
      .find((input) => input.payload.type === "lot_won");
    expect(won?.userId).toBe(NEW_BIDDER);
    expect(won?.payload.meta?.bidAmount).toBe("1000.00");
  });

  it("tells the consignor the lot sold when it closes early", async () => {
    const { stageDispatch, done } = run(true);
    await done;
    const ended = stageDispatch.mock.calls
      .map(([input]) => input)
      .find((input) => input.payload.type === "lot_ended_seller");
    expect(ended?.userId).toBe(SELLER);
    expect(ended?.idempotencyKey).toBe(`lot_ended_seller:${LOT_ID}:${SELLER}`);
    expect(ended?.payload.meta).toMatchObject({ outcome: "sold", hammerPrice: "1000.00" });
  });

  it("does not announce the end of a lot that is still running", async () => {
    const { stageDispatch, done } = run(false);
    await done;
    expect(
      stageDispatch.mock.calls.some(([input]) => input.payload.type === "lot_ended_seller"),
    ).toBe(false);
  });
});
