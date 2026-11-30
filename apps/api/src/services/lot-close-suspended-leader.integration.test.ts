import { createDb } from "@auction/db";
import {
  bid,
  bidIdentityDirectory,
  bidInvoice,
  legalEntity,
  legalEntityMember,
  lot,
} from "@auction/db/schema";
import { InvoiceRaiser } from "@auction/finance-runtime";
import { writeBidUserProfile } from "@auction/persistence/bid-user-profile-sync";
import {
  DrizzleAntiShillingRepository,
  DrizzleBidInvoiceRepository,
  DrizzleRepositoryFactory,
  DrizzleSaleRepository,
} from "@auction/persistence/repositories";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../testing/identity-user-fixtures.js";
import type { INotificationOutboxService } from "./interfaces/notification-outbox.js";
import { createClerkOutcomeStack } from "./lot-lifecycle/lot-lifecycle.test-helpers.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * A suspended bidder who leads at close is skipped (#1716). The lot goes to the next bidder at that
 * bidder's own price: the stored price, the winning bid, the won notice and the invoice all agree.
 */
describe.skipIf(!HAS_DB)("closing a lot whose leader is suspended (integration)", () => {
  const sellerUser = "suspclose_seller_u";
  const leaderUser = "suspclose_leader_u";
  const runnerUpUser = "suspclose_runner_u";
  const sellerLe = "77777777-7777-4777-8777-777777777771";
  const leaderLe = "77777777-7777-4777-8777-777777777772";
  const runnerUpLe = "77777777-7777-4777-8777-777777777773";
  const lotId = "77777777-7777-4777-8777-777777777780";
  const users = [sellerUser, leaderUser, runnerUpUser];
  const entities: Array<[string, string]> = [
    [sellerLe, sellerUser],
    [leaderLe, leaderUser],
    [runnerUpLe, runnerUpUser],
  ];

  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repos = new DrizzleRepositoryFactory(db);

  async function cleanup(): Promise<void> {
    await db.delete(bidInvoice).where(eq(bidInvoice.lotId, lotId));
    await db.delete(bid).where(eq(bid.lotId, lotId));
    await db.delete(lot).where(eq(lot.id, lotId));
    await db.delete(legalEntityMember).where(
      inArray(
        legalEntityMember.legalEntityId,
        entities.map(([id]) => id),
      ),
    );
    await db.delete(legalEntity).where(
      inArray(
        legalEntity.id,
        entities.map(([id]) => id),
      ),
    );
    await db.delete(bidIdentityDirectory).where(inArray(bidIdentityDirectory.subjectId, users));
    await deleteIdentityUserFixtures(db, users);
  }

  beforeEach(async () => {
    await cleanup();
    const t = new Date();
    await seedIdentityUserFixtures(
      db,
      users.map((id) => ({ id, name: id, email: `${id}@integration.test` })),
    );
    await db.insert(bidIdentityDirectory).values(
      users.map((id) => ({
        subjectId: id,
        email: `${id}@integration.test`,
        name: id,
        identityCreatedAt: t,
      })),
    );
    for (const [id, owner] of entities) {
      await db.insert(legalEntity).values({
        id,
        displayName: owner,
        kind: "individual",
        subkind: "private_collector",
        createdByUserId: owner,
        status: "approved",
      });
      await db
        .insert(legalEntityMember)
        .values({ legalEntityId: id, userId: owner, role: "owner", acceptedAt: t });
    }
    await db.insert(lot).values({
      id: lotId,
      sellerLegalEntityId: sellerLe,
      title: "Suspended leader lot",
      images: [],
      auctionType: "english",
      startingPrice: "100.00",
      reservePrice: "100.00",
      // The stored price is the leader's, as the bid pipeline leaves it.
      currentPrice: "1800.00",
      minBidIncrement: "100.00",
      startTime: new Date(t.getTime() - 86_400_000),
      endTime: new Date(t.getTime() - 3_600_000),
      status: "active",
    });
    await db.insert(bid).values([
      {
        lotId,
        bidderId: runnerUpUser,
        subjectId: runnerUpUser,
        buyerLegalEntityId: runnerUpLe,
        amount: "1700.00",
        createdAt: new Date(t.getTime() - 2000),
      },
      {
        lotId,
        bidderId: leaderUser,
        subjectId: leaderUser,
        buyerLegalEntityId: leaderLe,
        amount: "1800.00",
        isWinning: true,
        createdAt: new Date(t.getTime() - 1000),
      },
    ]);
  });

  afterEach(cleanup);

  it("sells to the runner-up at the runner-up's price, and invoices and notifies that price", async () => {
    await writeBidUserProfile(db, leaderUser, { suspendedAt: new Date(), suspendedReason: "x" });
    const staged: Array<{ userId: string; payload: unknown }> = [];
    const notificationOutbox: INotificationOutboxService = {
      stageDispatch: async (input) => {
        staged.push({ userId: input.userId, payload: input.payload });
      },
    };
    const { clerkOutcomes } = createClerkOutcomeStack({
      repos,
      antiShillingGuard: new DrizzleAntiShillingRepository(db),
      notificationOutbox,
      saleRepo: new DrizzleSaleRepository(db),
    });
    const current = await repos.root.lot.findById(lotId);

    const outcome = await clerkOutcomes.finalizeTimedLotEnding(
      current as NonNullable<typeof current>,
      new Date(),
    );

    expect(outcome?.winnerId).toBe(runnerUpUser);
    const closed = await repos.root.lot.findById(lotId);
    expect(closed).toMatchObject({
      status: "ended",
      winnerId: runnerUpUser,
      buyerLegalEntityId: runnerUpLe,
      currentPrice: "1700.00",
    });
    const bids = await db.select().from(bid).where(eq(bid.lotId, lotId));
    const winning = bids.filter((b) => b.isWinning);
    expect(winning.map((b) => b.bidderId)).toEqual([runnerUpUser]);

    const won = staged.find((s) => s.userId === runnerUpUser);
    const wonText = JSON.stringify(won?.payload);
    expect(wonText).toContain("1700.00");
    expect(wonText).not.toContain("1800.00");
    // An organisation's win is stamped with the organisation, so that account's mute applies.
    expect(won?.payload).toMatchObject({ type: "lot_won", legalEntityId: runnerUpLe });

    const raiser = new InvoiceRaiser({
      invoices: new DrizzleBidInvoiceRepository(db),
      sales: new DrizzleSaleRepository(db),
    });
    const priced = await raiser.price(closed as NonNullable<typeof closed>);
    expect(priced.lines.find((l) => l.kind === "hammer")?.amountPence).toBe(170_000);
  });

  it("keeps the price and winning bid when the leader is not suspended", async () => {
    const staged: Array<{ userId: string; payload: unknown }> = [];
    const { clerkOutcomes } = createClerkOutcomeStack({
      repos,
      antiShillingGuard: new DrizzleAntiShillingRepository(db),
      notificationOutbox: {
        stageDispatch: async (input) => {
          staged.push({ userId: input.userId, payload: input.payload });
        },
      },
    });
    const current = await repos.root.lot.findById(lotId);
    await clerkOutcomes.finalizeTimedLotEnding(current as NonNullable<typeof current>, new Date());

    expect(await repos.root.lot.findById(lotId)).toMatchObject({
      winnerId: leaderUser,
      currentPrice: "1800.00",
    });
    expect(staged.find((s) => s.userId === leaderUser)?.payload).toMatchObject({
      type: "lot_won",
      legalEntityId: leaderLe,
    });
  });
});
