import { createDb } from "@auction/db";
import { bid, bidIdentityDirectory, legalEntity, legalEntityMember, lot } from "@auction/db/schema";
import { writeBidUserProfile } from "@auction/persistence/bid-user-profile-sync";
import { DrizzleBidRepository } from "@auction/persistence/repositories";
import { describe, expect, it } from "vitest";
import { seedIdentityUserFixtures } from "../testing/identity-user-fixtures.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("findEligibleBidsForLotClose and suspension (integration)", () => {
  const sellerId = "closesusp_seller_u";
  const buyer = (i: number) => `closesusp_b${i}_u`;
  const sellerLeId = "66666666-6666-4666-8666-666666666660";
  const buyerLe = (i: number) => `66666666-6666-4666-8666-66666666666${i + 1}`;
  const lotId = "66666666-6666-4666-8666-666666666670";

  async function inRolledBackTx(
    body: (
      repo: DrizzleBidRepository,
      tx: Parameters<typeof writeBidUserProfile>[0],
    ) => Promise<void>,
  ): Promise<void> {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const rollback = new Error("rollback_test_tx");
    try {
      await db.transaction(async (tx) => {
        const t = new Date();
        const people = [sellerId, buyer(0), buyer(1)];
        await seedIdentityUserFixtures(
          tx,
          people.map((id) => ({
            id,
            name: id,
            email: `${id}@integration.test`,
            createdAt: t,
            updatedAt: t,
          })),
        );
        await tx.insert(bidIdentityDirectory).values(
          people.map((id) => ({
            subjectId: id,
            email: `${id}@integration.test`,
            name: id,
            identityCreatedAt: t,
          })),
        );
        const entities: Array<[string, string]> = [
          [sellerLeId, sellerId],
          [buyerLe(0), buyer(0)],
          [buyerLe(1), buyer(1)],
        ];
        for (const [id, owner] of entities) {
          await tx.insert(legalEntity).values({
            id,
            displayName: owner,
            kind: "individual",
            subkind: "private_collector",
            createdByUserId: owner,
            status: "approved",
          });
          await tx.insert(legalEntityMember).values({
            legalEntityId: id,
            userId: owner,
            role: "owner",
            acceptedAt: t,
          });
        }
        await tx.insert(lot).values({
          id: lotId,
          sellerLegalEntityId: sellerLeId,
          title: "Close lot",
          images: [],
          auctionType: "english",
          startingPrice: "100.00",
          reservePrice: "100.00",
          currentPrice: "300.00",
          startTime: new Date(t.getTime() - 86_400_000),
          endTime: new Date(t.getTime() - 3_600_000),
          status: "active",
        });
        await tx.insert(bid).values(
          [0, 1].map((i) => ({
            lotId,
            bidderId: buyer(i),
            subjectId: buyer(i),
            buyerLegalEntityId: buyerLe(i),
            amount: `${300 - i * 100}.00`,
            createdAt: new Date(t.getTime() + i * 1000),
          })),
        );
        await body(new DrizzleBidRepository(tx), tx);
        throw rollback;
      });
    } catch (e) {
      if (e instanceof Error && e.message === rollback.message) return;
      throw e;
    }
  }

  const params = {
    sellerLegalEntityId: sellerLeId,
    reservePrice: "100.00",
    sort: "english" as const,
  };

  it("passes the lot to the next eligible bid when the leading bidder is suspended", async () => {
    await inRolledBackTx(async (repo, tx) => {
      await writeBidUserProfile(tx, buyer(0), { suspendedAt: new Date(), suspendedReason: "x" });

      const eligible = await repo.findEligibleBidsForLotClose(lotId, params);

      expect(eligible.map((b) => b.placedByUserId)).toEqual([buyer(1)]);
    });
  });

  it("returns no eligible bid when every bidder is suspended, so the lot is voided", async () => {
    await inRolledBackTx(async (repo, tx) => {
      for (const i of [0, 1]) {
        await writeBidUserProfile(tx, buyer(i), { suspendedAt: new Date(), suspendedReason: "x" });
      }

      expect(await repo.findEligibleBidsForLotClose(lotId, params)).toEqual([]);
    });
  });

  it("restores a bidder once the suspension is lifted", async () => {
    await inRolledBackTx(async (repo, tx) => {
      await writeBidUserProfile(tx, buyer(0), { suspendedAt: new Date(), suspendedReason: "x" });
      await writeBidUserProfile(tx, buyer(0), { suspendedAt: null, suspendedReason: null });

      const eligible = await repo.findEligibleBidsForLotClose(lotId, params);

      expect(eligible[0]?.placedByUserId).toBe(buyer(0));
    });
  });
});
