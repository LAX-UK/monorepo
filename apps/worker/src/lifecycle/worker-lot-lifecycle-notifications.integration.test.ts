import { randomUUID } from "node:crypto";
import { LotEndedSellerNoticeStager } from "@auction/bidding-runtime";
import { createDb } from "@auction/db";
import { legalEntity, legalEntityMember, notificationOutbox, user } from "@auction/db/schema";
import {
  DrizzleLotSellerNoticeRecipientReader,
  DrizzleNotificationOutboxRepository,
} from "@auction/persistence/repositories";
import type { Lot } from "@auction/types";
import { eq, inArray, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WorkerLotLifecycleNotifications } from "./worker-lot-lifecycle-notifications.js";
import { WorkerNotificationFactory } from "./worker-notification-factory.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("worker timed close tells the selling account (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const entityId = randomUUID();
  const lotId = randomUUID();
  const now = new Date();
  const people = {
    owner: `wk-seller-owner-${randomUUID()}`,
    consignor: `wk-seller-consignor-${randomUUID()}`,
    viewer: `wk-seller-viewer-${randomUUID()}`,
  };
  const lot = {
    id: lotId,
    title: "Blue Vase",
    currentPrice: "500.00",
    saleId: null,
    sellerLegalEntityId: entityId,
  } as Lot;

  const notifications = () =>
    new WorkerLotLifecycleNotifications({
      repoFactory: {} as never,
      watchlist: {} as never,
      redis: {} as never,
      notificationOutbox: new DrizzleNotificationOutboxRepository(db),
      saleRepo: { findById: async () => null } as never,
      sellerNotice: new LotEndedSellerNoticeStager(
        new DrizzleLotSellerNoticeRecipientReader(db),
        new WorkerNotificationFactory(),
      ),
    });

  const staged = () =>
    db
      .select()
      .from(notificationOutbox)
      .where(like(notificationOutbox.idempotencyKey, `%${lotId}%`));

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
      { legalEntityId: entityId, userId: people.viewer, role: "viewer", acceptedAt: now },
    ]);
  });

  afterAll(async () => {
    await db
      .delete(notificationOutbox)
      .where(like(notificationOutbox.idempotencyKey, `%${lotId}%`));
    await db.delete(legalEntityMember).where(eq(legalEntityMember.legalEntityId, entityId));
    await db.delete(legalEntity).where(eq(legalEntity.id, entityId));
    await db.delete(user).where(inArray(user.id, Object.values(people)));
  });

  it("stages one lot-ended notice per owner and consignor when the lot closes unsold, and none for a viewer", async () => {
    await db.transaction((tx) =>
      notifications().stageLotCloseNotificationsInTransaction({
        lot,
        winnerId: null,
        bid: { listForLotSettlement: async () => [] },
        tx,
      }),
    );
    const rows = await staged();
    expect(rows.map((r) => r.userId).sort()).toEqual([people.owner, people.consignor].sort());
    for (const row of rows) {
      expect(row.idempotencyKey).toBe(`lot_ended_seller:${lotId}:${row.userId}`);
      expect(row.payload).toMatchObject({
        type: "lot_ended_seller",
        legalEntityId: entityId,
        meta: { outcome: "unsold" },
      });
    }
  });

  it("is idempotent when the close is replayed", async () => {
    await db.transaction((tx) =>
      notifications().stageLotCloseNotificationsInTransaction({
        lot,
        winnerId: null,
        bid: { listForLotSettlement: async () => [] },
        tx,
      }),
    );
    expect(await staged()).toHaveLength(2);
  });
});
