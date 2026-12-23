import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { legalEntity, user } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzleKycRepository } from "./drizzle-kyc.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("DrizzleKycRepository.getPendingExposure (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repo = new DrizzleKycRepository(db);
  const tag = randomUUID();
  const bidderId = `exposure-bidder-${tag}`;
  const rivalId = `exposure-rival-${tag}`;
  const entityId = randomUUID();
  const now = new Date();

  async function lot(currentPrice: number): Promise<string> {
    const id = randomUUID();
    await db.execute(
      `insert into lot (id, title, auction_type, status, starting_price, current_price, start_time, end_time, seller_legal_entity_id)
       values ('${id}', 'Exposure lot', 'english', 'active', 10, ${currentPrice}, now() - interval '1 hour', now() + interval '1 day', '${entityId}')` as never,
    );
    return id;
  }

  async function proxyBid(lotId: string, bidder: string, maxAmount: number, winning: boolean) {
    await db.execute(
      `insert into bid (id, lot_id, bidder_id, buyer_legal_entity_id, amount, max_auto_bid_amount, is_winning, is_auto_bid)
       values (gen_random_uuid(), '${lotId}', '${bidder}', '${entityId}', ${maxAmount}, ${maxAmount}, ${winning}, true)` as never,
    );
  }

  beforeAll(async () => {
    for (const id of [bidderId, rivalId]) {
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
      displayName: "Exposure seller",
      kind: "organisation",
      subkind: "gallery",
      createdByUserId: rivalId,
      status: "approved",
    });
  });

  afterAll(async () => {
    await db.execute(`delete from bid where bidder_id in ('${bidderId}', '${rivalId}')` as never);
    await db.execute(`delete from lot where seller_legal_entity_id = '${entityId}'` as never);
    await db.delete(legalEntity).where(eq(legalEntity.id, entityId));
    await db.execute(`delete from "user" where id in ('${bidderId}', '${rivalId}')` as never);
  });

  it("counts a maximum only while it is leading or above the current price", async () => {
    const leading = await lot(400);
    await proxyBid(leading, bidderId, 500, true);
    const stillAbove = await lot(300);
    await proxyBid(stillAbove, bidderId, 700, false);
    const outbid = await lot(900);
    await proxyBid(outbid, bidderId, 800, false);
    const outbidAtThePrice = await lot(600);
    await proxyBid(outbidAtThePrice, bidderId, 600, false);

    const exposure = await repo.getPendingExposure(bidderId);

    expect(exposure.total).toBe(500 + 700);
  });
});
