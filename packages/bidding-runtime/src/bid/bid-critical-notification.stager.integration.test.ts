import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { legalEntity, legalEntityMember, notificationOutbox, user } from "@auction/db/schema";
import type { IBidRepository } from "@auction/persistence/interfaces";
import {
  DrizzleLotSellerNoticeRecipientReader,
  DrizzleNotificationOutboxRepository,
} from "@auction/persistence/repositories";
import type { Bid, Lot } from "@auction/types";
import { eq, inArray, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LotEndedSellerNoticeStager } from "../lot-ended-seller-notice.stager.js";
import { NotificationFactory } from "../notification-factory.js";
import { BidCriticalNotificationStager } from "./bid-critical-notification.stager.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("buy-now close tells the selling account (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const entityId = randomUUID();
  const lotId = randomUUID();
  const now = new Date();
  const people = {
    owner: `bn-seller-owner-${randomUUID()}`,
    consignor: `bn-seller-consignor-${randomUUID()}`,
    buyer: `bn-buyer-${randomUUID()}`,
  };
  const outboxRepo = new DrizzleNotificationOutboxRepository(db);
  const factory = new NotificationFactory();

  beforeAll(async () => {
    for (const id of Object.values(people)) {
      await db.insert(user).values({
        id,
        name: id,
        email: `${id}@integration.test`,
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      });
    }
    await db.insert(legalEntity).values({
      id: entityId,
      displayName: "Seller org",
      kind: "organisation",
      subkind: "gallery",
      createdByUserId: people.owner,
      status: "approved",
    });
    await db.insert(legalEntityMember).values([
      { legalEntityId: entityId, userId: people.owner, role: "owner", acceptedAt: now },
      { legalEntityId: entityId, userId: people.consignor, role: "consignor", acceptedAt: now },
    ]);
  });

  afterAll(async () => {
    await db
      .delete(notificationOutbox)
      .where(inArray(notificationOutbox.userId, Object.values(people)));
    await db.delete(legalEntityMember).where(eq(legalEntityMember.legalEntityId, entityId));
    await db.delete(legalEntity).where(eq(legalEntity.id, entityId));
    await db.delete(user).where(inArray(user.id, Object.values(people)));
  });

  it("stages the sold notice for each owner and consignor of the selling account", async () => {
    const stager = new BidCriticalNotificationStager(
      { stageDispatch: async (input, tx) => void (await outboxRepo.stage(input, tx)) },
      factory,
      null,
      new LotEndedSellerNoticeStager(new DrizzleLotSellerNoticeRecipientReader(db), factory),
    );
    const lotRow = {
      id: lotId,
      title: "Blue Vase",
      currentPrice: "400.00",
      saleId: null,
      sellerLegalEntityId: entityId,
    } as Lot;
    await db.transaction((tx) =>
      stager.stageInTransaction({
        lotId,
        lotRow,
        created: { id: randomUUID(), amount: "500.00", placedByUserId: people.buyer } as Bid,
        prevWinnerId: null,
        prevWinnerLegalEntityId: null,
        endedEarly: true,
        bids: { listDistinctBidderAccounts: async () => [] } as unknown as IBidRepository,
        tx,
      }),
    );
    const rows = await db
      .select()
      .from(notificationOutbox)
      .where(like(notificationOutbox.idempotencyKey, `lot_ended_seller:${lotId}:%`));
    expect(rows.map((r) => r.userId).sort()).toEqual([people.owner, people.consignor].sort());
    expect(rows[0]?.payload).toMatchObject({
      type: "lot_ended_seller",
      meta: { outcome: "sold", hammerPrice: "500.00" },
    });
  });
});
