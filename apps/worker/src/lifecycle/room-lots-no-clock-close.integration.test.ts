import { randomUUID } from "node:crypto";
import { closeDb, createDb } from "@auction/db";
import {
  bidIdentityDirectory,
  legalEntity,
  lot,
  notificationOutbox,
  sale,
  user,
} from "@auction/db/schema";
import { eq, inArray, like } from "drizzle-orm";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createWorkerRepositories } from "../container/create-worker-repositories.js";
import { createWorkerLifecycleExecutor } from "./create-worker-lifecycle-executor.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

const DAY = 86_400_000;

/**
 * Room sales (onsite and hybrid) never close lots by the clock, before the room goes live as well
 * as while it runs; online lots in the same tick still close on time. Goes through the worker's
 * real composition root as the worker's own database role.
 */
describe.skipIf(!ownerUrl || !workerUrl)(
  "room sale lots are never closed by the clock (composition root)",
  { timeout: 60_000 },
  () => {
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const owner = createDb(ownerUrl!);
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const workerDb = createDb(workerUrl!);
    const now = new Date();
    const run = randomUUID().slice(0, 8);
    const userId = `rc-user-${run}`;
    const entityId = randomUUID();
    const saleIds: string[] = [];
    const lotIds: string[] = [];

    async function lotIn(
      deliveryMode: "online" | "onsite" | "hybrid",
      endTime: Date,
    ): Promise<string> {
      const saleId = randomUUID();
      saleIds.push(saleId);
      await owner.insert(sale).values({
        id: saleId,
        title: `No clock close ${saleId.slice(0, 4)}`,
        deliveryMode,
        status: "active",
        startTime: new Date(now.getTime() - 2 * DAY),
        endTime: new Date(now.getTime() - 3_600_000),
        createdByLegalEntityId: entityId,
      });
      const id = randomUUID();
      lotIds.push(id);
      await owner.insert(lot).values({
        id,
        saleId,
        sellerLegalEntityId: entityId,
        title: "No clock close lot",
        images: [],
        auctionType: "english",
        startingPrice: "100.00",
        currentPrice: "100.00",
        minBidIncrement: "10.00",
        startTime: new Date(now.getTime() - 2 * DAY),
        endTime,
        status: "active",
      });
      return id;
    }

    const statusOf = async (id: string) =>
      (await owner.select({ status: lot.status }).from(lot).where(eq(lot.id, id)))[0]?.status;

    const executor = () =>
      createWorkerLifecycleExecutor({
        db: workerDb,
        repos: createWorkerRepositories(workerDb, { DOMAIN_EVENT_PUBLISH_VALIDATE: "off" }),
        redis: {} as never,
        log: pino({ level: "silent" }),
        onLotActivated: null,
      }).lotLifecycleService;

    const past = () => new Date(now.getTime() - 3_600_000);
    let onsite: string;
    let hybrid: string;
    let online: string;
    let hybridExtended: string;

    beforeAll(async () => {
      await owner.insert(user).values({
        id: userId,
        name: userId,
        email: `${userId}@integration.test`,
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      });
      await owner
        .insert(bidIdentityDirectory)
        .values({
          subjectId: userId,
          email: `${userId}@integration.test`,
          name: userId,
          identityCreatedAt: now,
        })
        .onConflictDoNothing();
      await owner.insert(legalEntity).values({
        id: entityId,
        displayName: "No clock close entity",
        kind: "individual",
        subkind: "private_collector",
        createdByUserId: userId,
        status: "approved",
      });
      onsite = await lotIn("onsite", past());
      hybrid = await lotIn("hybrid", past());
      online = await lotIn("online", past());
      // An anti-snipe extension moved this lot's end later than the job that is firing.
      hybridExtended = await lotIn("hybrid", new Date(now.getTime() + 600_000));
    });

    afterAll(async () => {
      await owner
        .delete(notificationOutbox)
        .where(like(notificationOutbox.idempotencyKey, `%:${online}:%`));
      await owner.delete(lot).where(inArray(lot.id, lotIds));
      await owner.delete(sale).where(inArray(sale.id, saleIds));
      await owner.delete(legalEntity).where(eq(legalEntity.id, entityId));
      await owner.delete(bidIdentityDirectory).where(eq(bidIdentityDirectory.subjectId, userId));
      await owner.delete(user).where(eq(user.id, userId));
      await closeDb(owner);
      await closeDb(workerDb);
    });

    it("leaves onsite and hybrid lots with no session active, and closes the online lot, in one tick", async () => {
      await executor().runTransitions(now);
      expect(await statusOf(onsite)).toBe("active");
      expect(await statusOf(hybrid)).toBe("active");
      expect(await statusOf(online)).toBe("ended");
    });

    it("consumes an end job for a room lot without closing it", async () => {
      const service = executor();
      expect(await service.processEndJob(onsite, now)).toEqual({});
      expect(await service.processEndJob(hybrid, now)).toEqual({});
      expect(await statusOf(onsite)).toBe("active");
      expect(await statusOf(hybrid)).toBe("active");
    });

    it("consumes an anti-snipe-rescheduled end job on a hybrid lot before go-live, with no deferral", async () => {
      const outcome = await executor().processEndJob(hybridExtended, now);
      expect(outcome).toEqual({});
      expect(await statusOf(hybridExtended)).toBe("active");
    });
  },
);
