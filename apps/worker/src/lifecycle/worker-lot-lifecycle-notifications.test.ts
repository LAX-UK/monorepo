import { LotEndedSellerNoticeStager } from "@auction/bidding-runtime";
import type { INotificationOutboxRepository } from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { WorkerLotLifecycleNotifications } from "./worker-lot-lifecycle-notifications.js";
import { WorkerNotificationFactory } from "./worker-notification-factory.js";

const LOT_ID = "9b7d0a52-1f43-4b7a-8a55-0c2f6e1d3a90";
const SELLER = "0d1e2f3a-4b5c-4d6e-8f7a-8b9c0d1e2f3a";
const SELLER_ENTITY = "5e7a1c3d-2b4f-4a6e-9c8d-7f6e5d4c3b2a";
const WINNER = "6c2d1e3f-7a8b-4c9d-8e0f-1a2b3c4d5e6f";

function build() {
  type Staged = { userId: string; idempotencyKey: string; payload: unknown };
  const stage = vi.fn(async (_input: Staged, _tx?: unknown) => undefined);
  const notifications = new WorkerLotLifecycleNotifications({
    repoFactory: {} as never,
    watchlist: {} as never,
    redis: {} as never,
    notificationOutbox: { stage } as unknown as INotificationOutboxRepository,
    saleRepo: { findById: vi.fn(async () => null) } as never,
    sellerNotice: new LotEndedSellerNoticeStager(
      { listSellerNoticeUserIds: async (entityId) => (entityId === SELLER_ENTITY ? [SELLER] : []) },
      new WorkerNotificationFactory(),
    ),
  });
  return { stage, notifications };
}

const lot = {
  id: LOT_ID,
  title: "Blue Vase",
  currentPrice: "500.00",
  saleId: null,
  sellerLegalEntityId: SELLER_ENTITY,
  endTime: new Date("2026-11-25T18:00:00.000Z"),
} as Lot;

const bidRepo = { listForLotSettlement: vi.fn(async () => []) };

describe("WorkerLotLifecycleNotifications lot close", () => {
  it("stages a sold notice for the consignor with the hammer price", async () => {
    const { stage, notifications } = build();
    await notifications.stageLotCloseNotificationsInTransaction({
      lot,
      winnerId: WINNER,
      bid: bidRepo,
      tx: {} as never,
    });
    const seller = stage.mock.calls
      .map(([input]) => input)
      .find((input) => input.userId === SELLER);
    expect(seller?.idempotencyKey).toBe(`lot_ended_seller:${LOT_ID}:${SELLER}`);
    expect(seller?.payload).toMatchObject({
      type: "lot_ended_seller",
      meta: { outcome: "sold", hammerPrice: "500.00" },
    });
  });

  it("stages an unsold notice when nobody won", async () => {
    const { stage, notifications } = build();
    await notifications.stageLotCloseNotificationsInTransaction({
      lot,
      winnerId: null,
      bid: bidRepo,
      tx: {} as never,
    });
    expect(stage).toHaveBeenCalledTimes(1);
    expect(stage.mock.calls[0]?.[0]).toMatchObject({
      userId: SELLER,
      payload: { type: "lot_ended_seller", meta: { outcome: "unsold" } },
    });
  });
});

describe("WorkerLotLifecycleNotifications lot opened", () => {
  function buildWith(publish: (channel: string, message: string) => Promise<number>) {
    return new WorkerLotLifecycleNotifications({
      repoFactory: {} as never,
      watchlist: {} as never,
      redis: { publish } as never,
      notificationOutbox: {} as never,
      saleRepo: {} as never,
      sellerNotice: {} as never,
    });
  }

  it("publishes lot_opened on the lot's channel", async () => {
    const publish = vi.fn(async (_channel: string, _message: string) => 1);
    await buildWith(publish).notifyLotOpened(lot);
    expect(publish).toHaveBeenCalledOnce();
    const [channel, message] = publish.mock.calls[0] as [string, string];
    expect(channel).toBe(`lot:${LOT_ID}:events`);
    expect(JSON.parse(message)).toMatchObject({
      type: "lot_opened",
      lotId: LOT_ID,
      endTime: "2026-11-25T18:00:00.000Z",
    });
  });

  it("a failed publish does not undo the opening", async () => {
    const publish = vi.fn(async (_channel: string, _message: string): Promise<number> => {
      throw new Error("redis down");
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(buildWith(publish).notifyLotOpened(lot)).resolves.toBeUndefined();
    error.mockRestore();
  });
});
