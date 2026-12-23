import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { legalEntity, legalEntityMember, lot, notificationOutbox } from "@auction/db/schema";
import {
  DrizzleNotificationOutboxRepository,
  DrizzleRepositoryFactory,
  DrizzleSaleRepository,
  DrizzleSaleroomSessionLookup,
} from "@auction/persistence/repositories";
import { eq, inArray, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NotificationOutboxService } from "../services/notification-outbox.service.js";
import { NotificationFactory } from "../services/notification.factory.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../testing/identity-user-fixtures.js";
import { createLotLifecycle } from "./create-lot-lifecycle.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * Goes through the real composition root, not a hand-built coordinator: if a future edit to
 * `createLotLifecycle` forgets the seller notice, a timed close would silently tell nobody, and
 * this test is the one that notices.
 */
describe.skipIf(!HAS_DB)("the API container's timed close tells the selling account", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const entityId = randomUUID();
  const lotId = randomUUID();
  const now = new Date();
  const people = {
    owner: `api-root-owner-${randomUUID()}`,
    admin: `api-root-admin-${randomUUID()}`,
  };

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
    ]);
    await db.insert(lot).values({
      id: lotId,
      sellerLegalEntityId: entityId,
      title: "Container close lot",
      images: [],
      auctionType: "english",
      startingPrice: "100.00",
      currentPrice: "100.00",
      minBidIncrement: "10.00",
      startTime: new Date(now.getTime() - 2 * 86_400_000),
      endTime: new Date(now.getTime() - 3_600_000),
      status: "active",
    });
  });

  afterAll(async () => {
    await db
      .delete(notificationOutbox)
      .where(like(notificationOutbox.idempotencyKey, `lot_ended_seller:${lotId}:%`));
    await db.delete(lot).where(eq(lot.id, lotId));
    await db.delete(legalEntityMember).where(eq(legalEntityMember.legalEntityId, entityId));
    await db.delete(legalEntity).where(eq(legalEntity.id, entityId));
    await deleteIdentityUserFixtures(db, Object.values(people));
  });

  it("stages a lot_ended_seller notice for the account's people when a lot closes", async () => {
    const repoFactory = new DrizzleRepositoryFactory(db);
    const saleRepo = new DrizzleSaleRepository(db);
    const { lotLifecycleService } = createLotLifecycle({
      db,
      infra: { cache: null },
      repos: {
        repoFactory,
        watchlistRepo: null,
        antiShillingGuard: null,
        saleroomSessionLookup: new DrizzleSaleroomSessionLookup(db),
        saleRepo,
        lotRepo: repoFactory.root.lot,
      },
      platform: {
        notificationDispatcher: null,
        notificationFactory: new NotificationFactory(),
        domainEventSink: null,
        lotLifecycleRecording: null,
        notificationService: null,
        notificationOutboxService: new NotificationOutboxService(
          new DrizzleNotificationOutboxRepository(db),
        ),
      },
    } as never);

    await lotLifecycleService.processEndJob(lotId, now);

    const rows = await db
      .select()
      .from(notificationOutbox)
      .where(like(notificationOutbox.idempotencyKey, `lot_ended_seller:${lotId}:%`));
    expect(rows.map((r) => r.userId).sort()).toEqual([people.owner, people.admin].sort());
    expect(rows[0]?.payload).toMatchObject({ type: "lot_ended_seller" });
    expect(
      await db
        .select()
        .from(lot)
        .where(inArray(lot.id, [lotId])),
    ).toMatchObject([{ status: "ended" }]);
  });
});
