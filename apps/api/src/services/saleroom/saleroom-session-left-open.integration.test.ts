import { createDb } from "@auction/db";
import { legalEntity, lot, sale, saleroomEvent, saleroomSession } from "@auction/db/schema";
import {
  DrizzleLotRepository,
  DrizzleRepositoryFactory,
  DrizzleSaleRepository,
  DrizzleSaleroomSessionLookup,
  DrizzleSaleroomSessionRepository,
} from "@auction/persistence/repositories";
import { eq, inArray } from "drizzle-orm";
import type { Redis } from "ioredis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { createLotLifecycleTestStack } from "../lot-lifecycle/lot-lifecycle.test-helpers.js";
import { SaleroomDisplayControlService } from "./saleroom-display-control.service.js";
import type { SaleroomSessionContext } from "./saleroom-session-context.js";
import { SaleroomSessionControlService } from "./saleroom-session-control.service.js";
import { SaleroomSessionReadService } from "./saleroom-session-read.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * A hybrid sale whose room session was left open after the clerk hammered the first lots: the
 * timed close skips its remaining lots while the session is live or paused, the read reports the
 * session as left open, and once the session is closed the next lifecycle tick ends them.
 */
describe.skipIf(!HAS_DB)("a room session left open (integration)", () => {
  const sellerUserId = "leftopen_seller_u";
  const sellerLeId = "77777777-7777-4777-8777-777777777771";
  const saleId = "77777777-7777-4777-8777-777777777772";
  const lotIds = [
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
  ] as const;

  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repos = new DrizzleRepositoryFactory(db);
  const sessions = new DrizzleSaleroomSessionRepository(db);
  const lifecycle = createLotLifecycleTestStack({
    repos,
    saleroomSessionLookup: new DrizzleSaleroomSessionLookup(db),
  });

  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);

  async function cleanup(): Promise<void> {
    await db.delete(lot).where(inArray(lot.id, [...lotIds]));
    await db.delete(sale).where(eq(sale.id, saleId));
    await db.delete(legalEntity).where(eq(legalEntity.id, sellerLeId));
    await deleteIdentityUserFixtures(db, [sellerUserId]);
  }

  beforeEach(async () => {
    await cleanup();
    await seedIdentityUserFixtures(db, [
      { id: sellerUserId, name: "Seller", email: `${sellerUserId}@integration.test` },
    ]);
    await db.insert(legalEntity).values({
      id: sellerLeId,
      displayName: "Seller",
      kind: "individual",
      subkind: "private_collector",
      createdByUserId: sellerUserId,
      status: "approved",
    });
    await db.insert(sale).values({
      id: saleId,
      title: "Left open",
      deliveryMode: "hybrid",
      status: "active",
      startTime: hoursAgo(30),
      endTime: hoursAgo(24),
      createdByLegalEntityId: sellerLeId,
    });
    await db.insert(lot).values(
      lotIds.map((id) => ({
        id,
        saleId,
        sellerLegalEntityId: sellerLeId,
        title: "Waiting lot",
        images: [],
        auctionType: "english" as const,
        startingPrice: "100.00",
        currentPrice: "100.00",
        minBidIncrement: "10.00",
        startTime: hoursAgo(30),
        endTime: hoursAgo(24),
        status: "active" as const,
      })),
    );
  });

  afterEach(cleanup);

  async function openSession(lastEventAt: Date): Promise<string> {
    const [session] = await db
      .insert(saleroomSession)
      .values({ saleId, status: "live", startedAt: hoursAgo(28) })
      .returning({ id: saleroomSession.id });
    const sessionId = session?.id as string;
    await db.insert(saleroomEvent).values({ sessionId, kind: "hammer", occurredAt: lastEventAt });
    return sessionId;
  }

  const lotStatuses = async () =>
    (await db.select({ id: lot.id, status: lot.status }).from(lot).where(eq(lot.saleId, saleId)))
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((row) => row.status);

  // The service behind the Close session button, with the real repositories and lifecycle.
  const controlService = () => {
    const ctx: SaleroomSessionContext = {
      sessionRepo: sessions,
      redis: { publish: async () => 0 } as unknown as Redis,
      lotLifecycle: lifecycle,
      saleRepo: new DrizzleSaleRepository(db),
      lotRepo: new DrizzleLotRepository(db),
      lotJobs: null,
      telephoneBidBookingService: null,
      displayPublisher: null,
    };
    return new SaleroomSessionControlService(ctx, new SaleroomDisplayControlService(ctx));
  };

  const readService = () =>
    new SaleroomSessionReadService({
      sessionRepo: sessions,
      saleRepo: new DrizzleSaleRepository(db),
    } as unknown as SaleroomSessionContext);

  it("skips the lots while the session is open, and the room closes once they are done", async () => {
    const sessionId = await openSession(hoursAgo(23));

    await lifecycle.runTransitions(new Date());
    expect(await lotStatuses()).toEqual(["active", "active"]);

    expect((await readService().getSessionWithRecentEvents(saleId)).leftOpen).toMatchObject({
      idleHours: 23,
    });

    // The clerk cannot close a room that still has lots to offer.
    const refused = await controlService().closeSession({ saleId, actorUserId: sellerUserId });
    expect(refused.isErr() && refused.error.status).toBe(409);
    expect(await lotStatuses()).toEqual(["active", "active"]);

    // Once every lot is done, Close works as the button does, and also records "closed".
    await lifecycle.closeActiveLotsUnsold(saleId);
    expect(await lotStatuses()).toEqual(["ended", "ended"]);
    const closed = await controlService().closeSession({ saleId, actorUserId: sellerUserId });
    expect(closed.isOk()).toBe(true);
    const events = await db
      .select({ kind: saleroomEvent.kind })
      .from(saleroomEvent)
      .where(eq(saleroomEvent.sessionId, sessionId));
    expect(events.map((e) => e.kind)).toContain("closed");
    expect((await readService().getSessionWithRecentEvents(saleId)).leftOpen).toBeNull();
  });

  it("does not report a room that is still in use as left open", async () => {
    await openSession(hoursAgo(1));
    expect((await readService().getSessionWithRecentEvents(saleId)).leftOpen).toBeNull();
  });
});
