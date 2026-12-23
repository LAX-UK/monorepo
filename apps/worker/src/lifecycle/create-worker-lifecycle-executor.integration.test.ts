import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { legalEntity, legalEntityMember, lot, notificationOutbox, user } from "@auction/db/schema";
import { eq, inArray, like } from "drizzle-orm";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createWorkerRepositories } from "../container/create-worker-repositories.js";
import { createWorkerLifecycleExecutor } from "./create-worker-lifecycle-executor.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/**
 * Goes through the worker's real composition root, as the worker's own database role: if the
 * executor were built without the seller notice, or the role could not read who acts for the
 * seller, a timed close would tell nobody and this test would notice.
 */
describe.skipIf(!ownerUrl || !workerUrl)(
  "the worker's timed close tells the selling account (composition root)",
  () => {
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const owner = createDb(ownerUrl!);
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const workerDb = createDb(workerUrl!);
    const entityId = randomUUID();
    const lotId = randomUUID();
    const now = new Date();
    const people = {
      owner: `wk-root-owner-${randomUUID()}`,
      admin: `wk-root-admin-${randomUUID()}`,
    };

    beforeAll(async () => {
      for (const id of Object.values(people)) {
        await owner.insert(user).values({
          id,
          name: id,
          email: `${id}@integration.test`,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        });
      }
      await owner.insert(legalEntity).values({
        id: entityId,
        displayName: "Seller org",
        kind: "organisation",
        subkind: "gallery",
        createdByUserId: people.owner,
        status: "approved",
      });
      await owner.insert(legalEntityMember).values([
        { legalEntityId: entityId, userId: people.owner, role: "owner", acceptedAt: now },
        { legalEntityId: entityId, userId: people.admin, role: "admin", acceptedAt: now },
      ]);
      await owner.insert(lot).values({
        id: lotId,
        sellerLegalEntityId: entityId,
        title: "Worker container close lot",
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
      await owner
        .delete(notificationOutbox)
        .where(like(notificationOutbox.idempotencyKey, `lot_ended_seller:${lotId}:%`));
      await owner.delete(lot).where(eq(lot.id, lotId));
      await owner.delete(legalEntityMember).where(eq(legalEntityMember.legalEntityId, entityId));
      await owner.delete(legalEntity).where(eq(legalEntity.id, entityId));
      await owner.delete(user).where(inArray(user.id, Object.values(people)));
    });

    it("stages a lot_ended_seller notice for the account's people when a lot closes", async () => {
      const executor = createWorkerLifecycleExecutor({
        db: workerDb,
        repos: createWorkerRepositories(workerDb, { DOMAIN_EVENT_PUBLISH_VALIDATE: "off" }),
        redis: {} as never,
        log: pino({ level: "silent" }),
        onLotActivated: null,
      });

      await executor.lotLifecycleService.processEndJob(lotId, now);

      const rows = await owner
        .select()
        .from(notificationOutbox)
        .where(like(notificationOutbox.idempotencyKey, `lot_ended_seller:${lotId}:%`));
      expect(rows.map((r) => r.userId).sort()).toEqual([people.owner, people.admin].sort());
      expect(rows[0]?.payload).toMatchObject({ type: "lot_ended_seller" });
    });
  },
);
