import { createDb } from "@auction/db";
import { bid, legalEntity, legalEntityMember, lot } from "@auction/db/schema";
import { DrizzleBidRepository } from "@auction/persistence/repositories";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../testing/identity-user-fixtures.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)(
  "DrizzleBidRepository.updateProxySettingsForBidderOnLot (integration)",
  () => {
    const sellerUserId = "pxs_seller_u";
    const buyer1UserId = "pxs_buyer1_u";
    const buyer2UserId = "pxs_buyer2_u";
    const sellerLeId = "6a666666-6666-4666-8666-666666666666";
    const buyer1LeId = "7a777777-7777-4777-8777-777777777771";
    const buyer2LeId = "7a777777-7777-4777-8777-777777777772";
    const lotId = "8a888888-8888-4888-8888-888888888888";
    const firstBidId = "9a999999-9999-4999-8999-999999999991";
    const secondBidId = "9a999999-9999-4999-8999-999999999992";

    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);

    async function cleanupFixture(): Promise<void> {
      await db.delete(bid).where(eq(bid.lotId, lotId));
      await db.delete(lot).where(eq(lot.id, lotId));
      await db
        .delete(legalEntityMember)
        .where(
          sql`${legalEntityMember.legalEntityId} IN (${sellerLeId}::uuid, ${buyer1LeId}::uuid, ${buyer2LeId}::uuid)`,
        );
      await db
        .delete(legalEntity)
        .where(
          sql`${legalEntity.id} IN (${sellerLeId}::uuid, ${buyer1LeId}::uuid, ${buyer2LeId}::uuid)`,
        );
      await deleteIdentityUserFixtures(db, [sellerUserId, buyer1UserId, buyer2UserId]);
    }

    beforeEach(async () => {
      await cleanupFixture();
    });

    afterEach(async () => {
      await cleanupFixture();
    });

    async function seed(): Promise<void> {
      const t = new Date();
      await seedIdentityUserFixtures(db, [
        {
          id: sellerUserId,
          name: "Seller",
          email: "p23_seller_u@integration.test",
          createdAt: t,
          updatedAt: t,
        },
        {
          id: buyer1UserId,
          name: "Buyer 1",
          email: "p23_buyer1_u@integration.test",
          createdAt: t,
          updatedAt: t,
        },
        {
          id: buyer2UserId,
          name: "Buyer 2",
          email: "p23_buyer2_u@integration.test",
          createdAt: t,
          updatedAt: t,
        },
      ]);

      await db.insert(legalEntity).values([
        {
          id: sellerLeId,
          displayName: "Seller Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: sellerUserId,
          status: "approved",
          createdAt: t,
          updatedAt: t,
        },
        {
          id: buyer1LeId,
          displayName: "Buyer 1",
          kind: "individual",
          subkind: "private_collector",
          createdByUserId: buyer1UserId,
          status: "approved",
          createdAt: t,
          updatedAt: t,
        },
        {
          id: buyer2LeId,
          displayName: "Buyer 2",
          kind: "individual",
          subkind: "private_collector",
          createdByUserId: buyer2UserId,
          status: "approved",
          createdAt: t,
          updatedAt: t,
        },
      ]);

      await db.insert(legalEntityMember).values([
        {
          legalEntityId: sellerLeId,
          userId: sellerUserId,
          role: "owner",
          isPrimaryAdmin: true,
          acceptedAt: t,
          createdAt: t,
        },
        {
          legalEntityId: buyer1LeId,
          userId: buyer1UserId,
          role: "owner",
          isPrimaryAdmin: true,
          acceptedAt: t,
          createdAt: t,
        },
        {
          legalEntityId: buyer2LeId,
          userId: buyer2UserId,
          role: "owner",
          isPrimaryAdmin: true,
          acceptedAt: t,
          createdAt: t,
        },
      ]);

      await db.insert(lot).values({
        id: lotId,
        sellerLegalEntityId: sellerLeId,
        title: "Proxy settings lot",
        images: [],
        auctionType: "english",
        startingPrice: "100.00",
        currentPrice: "110.00",
        minBidIncrement: "10.00",
        startTime: new Date(t.getTime() - 86_400_000),
        endTime: new Date(t.getTime() + 86_400_000),
        status: "active",
        createdAt: t,
        updatedAt: t,
      });

      await db.insert(bid).values([
        {
          id: firstBidId,
          lotId,
          bidderId: buyer1UserId,
          subjectId: buyer1UserId,
          buyerLegalEntityId: buyer1LeId,
          amount: "110.00",
          isWinning: true,
          isAutoBid: false,
          createdAt: t,
        },
        {
          id: secondBidId,
          lotId,
          bidderId: buyer2UserId,
          subjectId: buyer2UserId,
          buyerLegalEntityId: buyer2LeId,
          amount: "120.00",
          isWinning: false,
          isAutoBid: false,
          createdAt: new Date(t.getTime() + 1000),
        },
      ]);
    }

    async function proxyRow() {
      const rows = await db
        .select({
          max: bid.maxAutoBidAmount,
          step: bid.autoBidStepAmount,
          isAutoBid: bid.isAutoBid,
          setAt: bid.maxAutoBidSetAt,
        })
        .from(bid)
        .where(eq(bid.id, secondBidId));
      return rows[0];
    }

    it("sets the proxy and only moves maxAutoBidSetAt when the maximum changes", async () => {
      await seed();
      const repo = new DrizzleBidRepository(db);
      const first = await repo.updateProxySettingsForBidderOnLot(lotId, buyer2UserId, {
        maxAutoBidAmount: "300.00",
        autoBidStepAmount: "10.00",
      });
      expect(first).toBe(1);
      const afterFirst = await proxyRow();
      expect(Number(afterFirst?.max)).toBe(300);
      expect(afterFirst?.isAutoBid).toBe(true);
      expect(afterFirst?.setAt).toBeInstanceOf(Date);

      await repo.updateProxySettingsForBidderOnLot(lotId, buyer2UserId, {
        maxAutoBidAmount: "300.00",
        autoBidStepAmount: "20.00",
      });
      const sameMax = await proxyRow();
      expect(Number(sameMax?.step)).toBe(20);
      expect(sameMax?.setAt?.getTime()).toBe(afterFirst?.setAt?.getTime());

      await repo.updateProxySettingsForBidderOnLot(lotId, buyer2UserId, {
        maxAutoBidAmount: "400.00",
        autoBidStepAmount: "20.00",
      });
      const newMax = await proxyRow();
      expect(Number(newMax?.max)).toBe(400);
      expect(newMax?.setAt?.getTime()).toBeGreaterThan(afterFirst?.setAt?.getTime() ?? 0);
    });

    it("still sends well-formed SQL when the maximum is missing (no bare ::numeric)", async () => {
      await seed();
      const repo = new DrizzleBidRepository(db);
      const malformed = { autoBidStepAmount: "10.00" } as unknown as {
        maxAutoBidAmount: string;
        autoBidStepAmount: string;
      };
      await expect(
        repo.updateProxySettingsForBidderOnLot(lotId, buyer2UserId, malformed),
      ).resolves.toBe(1);
    });
  },
);
