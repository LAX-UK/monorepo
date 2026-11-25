import { randomUUID } from "node:crypto";
import { LotEndedSellerNoticeStager } from "@auction/bidding-runtime";
import { createDb } from "@auction/db";
import { legalEntity, legalEntityMember, notificationOutbox } from "@auction/db/schema";
import type { IBidRepository, IRepositoryFactory } from "@auction/persistence/interfaces";
import {
  DrizzleLotSellerNoticeRecipientReader,
  DrizzleNotificationOutboxRepository,
} from "@auction/persistence/repositories";
import type { Lot } from "@auction/types";
import { eq, inArray, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { NotificationOutboxService } from "../notification-outbox.service.js";
import { NotificationFactory } from "../notification.factory.js";
import { LotLifecycleNotificationCoordinator } from "./lot-lifecycle-notification.coordinator.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("API close paths tell the selling account (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const entityId = randomUUID();
  const timedLotId = randomUUID();
  const now = new Date();
  const people = {
    owner: `api-seller-owner-${randomUUID()}`,
    admin: `api-seller-admin-${randomUUID()}`,
    finance: `api-seller-finance-${randomUUID()}`,
  };
  const factory = new NotificationFactory();
  const outbox = new NotificationOutboxService(new DrizzleNotificationOutboxRepository(db));
  const sellerNotice = new LotEndedSellerNoticeStager(
    new DrizzleLotSellerNoticeRecipientReader(db),
    factory,
  );
  const lotFor = (id: string) =>
    ({
      id,
      title: "Blue Vase",
      currentPrice: "500.00",
      saleId: null,
      sellerLegalEntityId: entityId,
    }) as Lot;
  const staged = (lotId: string) =>
    db
      .select()
      .from(notificationOutbox)
      .where(like(notificationOutbox.idempotencyKey, `lot_ended_seller:${lotId}:%`));
  const noBids = { listDistinctBidderAccounts: async () => [] } as unknown as IBidRepository;

  beforeAll(async () => {
    await seedIdentityUserFixtures(
      db,
      Object.values(people).map((id) => ({ id, name: id, email: `${id}@integration.test` })),
    );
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
      { legalEntityId: entityId, userId: people.admin, role: "admin", acceptedAt: now },
      { legalEntityId: entityId, userId: people.finance, role: "finance", acceptedAt: now },
    ]);
  });

  afterAll(async () => {
    await db
      .delete(notificationOutbox)
      .where(inArray(notificationOutbox.userId, Object.values(people)));
    await db.delete(legalEntityMember).where(eq(legalEntityMember.legalEntityId, entityId));
    await db.delete(legalEntity).where(eq(legalEntity.id, entityId));
    await deleteIdentityUserFixtures(db, Object.values(people));
  });

  it("a timed close stages the sold notice for the account's owner and admin", async () => {
    const coordinator = new LotLifecycleNotificationCoordinator(
      {} as IRepositoryFactory,
      null,
      null,
      null,
      factory,
      null,
      outbox,
      null,
      sellerNotice,
      { notifyLotOpened: async () => undefined },
    );
    await db.transaction((tx) =>
      coordinator.stageLotCloseNotificationsInTransaction({
        lot: lotFor(timedLotId),
        winnerId: null,
        bid: noBids,
        tx,
      }),
    );
    const rows = await staged(timedLotId);
    expect(rows.map((r) => r.userId).sort()).toEqual([people.owner, people.admin].sort());
    expect(rows[0]?.payload).toMatchObject({ type: "lot_ended_seller" });
  });
});
