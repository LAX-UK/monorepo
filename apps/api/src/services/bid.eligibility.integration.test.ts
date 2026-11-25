import { AbsenteeBidService, NO_LOT_ENDED_SELLER_NOTICE } from "@auction/bidding-runtime";
import { createDb } from "@auction/db";
import {
  absenteeBid,
  bid,
  bidIdentityDirectory,
  bidUserProfile,
  domainEvent,
  legalEntity,
  legalEntityMember,
  lot,
} from "@auction/db/schema";
import { writeBidUserProfile } from "@auction/persistence/bid-user-profile-sync";
import {
  DrizzleAbsenteeBidRepository,
  DrizzleKycRepository,
  DrizzleRepositoryFactory,
  createDrizzleLegalEntityRepository,
} from "@auction/persistence/repositories";
import { and, eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBidEligibilityForTest } from "../container/create-bid-eligibility.js";
import type { IKycService } from "../services/interfaces/kyc-service.js";
import { LotStrategyFactory } from "../strategies/strategy.factory.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../testing/identity-user-fixtures.js";
import { BidService } from "./bid.service.js";
import { DomainEventSink } from "./domain-event-sink.js";
import { DomainEventPublisher } from "./domain-event.publisher.js";
import { KycGateService } from "./kyc/kyc-gate.service.js";
import { NotificationFactory } from "./notification.factory.js";
import { NotificationService } from "./notification.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const KYC_THRESHOLD = 1000;

describe.skipIf(!HAS_DB)(
  "Bid eligibility on direct bids, standing maximums and absentee replay (integration)",
  () => {
    const ids = {
      seller: "bidelig_seller_u",
      alice: "bidelig_alice_u",
      bob: "bidelig_bob_u",
    };
    const userIds = Object.values(ids);
    const sellerLeId = "88888888-8888-4888-8888-888888888881";
    const aliceLeId = "88888888-8888-4888-8888-888888888882";
    const bobLeId = "88888888-8888-4888-8888-888888888883";
    const entityIds = [sellerLeId, aliceLeId, bobLeId];
    const lotId = "99999999-9999-4999-8999-999999999991";
    const otherLotId = "99999999-9999-4999-8999-999999999992";
    const lotIds = [lotId, otherLotId];

    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const kycGate = new KycGateService(new DrizzleKycRepository(db), KYC_THRESHOLD, "GBP");
    const kycService = Object.assign(kycGate, {
      isConfigured: () => true,
    }) as unknown as IKycService;
    const service = new BidService({
      repos: new DrizzleRepositoryFactory(db),
      strategyFactory: new LotStrategyFactory(),
      lotEndedSellerNotice: NO_LOT_ENDED_SELLER_NOTICE,
      cache: { set: async () => {}, get: async () => null, del: async () => {} },
      notifications: new NotificationService(
        { notifyBidPlaced: async () => {} },
        {
          notifyLotExtended: async () => {},
          notifyLotEnded: async () => {},
          notifyProxyCancelled: async () => {},
        },
      ),
      notificationFactory: new NotificationFactory(),
      lotJobs: null,
      legalEntityRepository: createDrizzleLegalEntityRepository(db),
      domainEventSink: new DomainEventSink(new DomainEventPublisher(), db),
      bidEligibility: createBidEligibilityForTest(db, { kycService }),
    });

    async function cleanup(): Promise<void> {
      await db.delete(domainEvent).where(inArray(domainEvent.aggregateId, lotIds));
      await db.delete(absenteeBid).where(inArray(absenteeBid.lotId, lotIds));
      await db.delete(bid).where(inArray(bid.lotId, lotIds));
      await db.delete(lot).where(inArray(lot.id, lotIds));
      await db.delete(legalEntityMember).where(inArray(legalEntityMember.legalEntityId, entityIds));
      await db.delete(legalEntity).where(inArray(legalEntity.id, entityIds));
      await db.delete(bidUserProfile).where(inArray(bidUserProfile.userId, userIds));
      await db.delete(bidIdentityDirectory).where(inArray(bidIdentityDirectory.subjectId, userIds));
      await deleteIdentityUserFixtures(db, userIds);
    }

    beforeEach(async () => {
      await cleanup();
      const t = new Date();
      await seedIdentityUserFixtures(
        db,
        userIds.map((id) => ({ id, name: id, email: `${id}@integration.test` })),
      );
      await db.insert(bidIdentityDirectory).values(
        userIds.map((id) => ({
          subjectId: id,
          email: `${id}@integration.test`,
          name: id,
          identityCreatedAt: t,
        })),
      );
      await db.insert(legalEntity).values(
        [
          [sellerLeId, ids.seller],
          [aliceLeId, ids.alice],
          [bobLeId, ids.bob],
        ].map(([id, owner]) => ({
          id: id as string,
          displayName: owner as string,
          kind: "individual" as const,
          subkind: "private_collector" as const,
          createdByUserId: owner as string,
          status: "approved" as const,
        })),
      );
      await db.insert(legalEntityMember).values(
        [
          [sellerLeId, ids.seller],
          [aliceLeId, ids.alice],
          [bobLeId, ids.bob],
        ].map(([legalEntityId, userId]) => ({
          legalEntityId: legalEntityId as string,
          userId: userId as string,
          role: "owner" as const,
          acceptedAt: t,
        })),
      );
      await db.insert(lot).values(
        lotIds.map((id) => ({
          id,
          sellerLegalEntityId: sellerLeId,
          title: "Eligibility lot",
          images: [],
          auctionType: "english" as const,
          startingPrice: "100.00",
          currentPrice: "100.00",
          minBidIncrement: "10.00",
          startTime: new Date(t.getTime() - 86_400_000),
          endTime: new Date(t.getTime() + 86_400_000),
          status: "active" as const,
        })),
      );
    });

    afterEach(cleanup);

    const alice = (amount: number, maxAutoBidAmount?: number) =>
      service.placeBid({
        placedByUserId: ids.alice,
        buyerLegalEntityId: aliceLeId,
        lotId,
        amount,
        ...(maxAutoBidAmount != null ? { maxAutoBidAmount } : {}),
      });
    const bob = (amount: number) =>
      service.placeBid({
        placedByUserId: ids.bob,
        buyerLegalEntityId: bobLeId,
        lotId,
        amount,
      });

    async function winnerId(): Promise<string | null> {
      const [row] = await db
        .select({ by: bid.bidderId })
        .from(bid)
        .where(and(eq(bid.lotId, lotId), eq(bid.isWinning, true)));
      return row?.by ?? null;
    }

    describe("suspension", () => {
      it("refuses a bid from a suspended account", async () => {
        await writeBidUserProfile(db, ids.alice, { suspendedAt: new Date(), suspendedReason: "x" });

        const result = await alice(110);

        expect(result.isErr() && [result.error.status, result.error.code]).toEqual([
          403,
          "account_suspended",
        ]);
      });

      it("stops a suspended account's standing maximum competing, and records why", async () => {
        expect((await alice(110, 500)).isOk()).toBe(true);
        await writeBidUserProfile(db, ids.alice, { suspendedAt: new Date(), suspendedReason: "x" });

        const result = await bob(120);

        expect(result.isOk()).toBe(true);
        expect(await winnerId()).toBe(ids.bob);
        const events = await db
          .select({ payload: domainEvent.payload })
          .from(domainEvent)
          .where(
            and(
              eq(domainEvent.aggregateId, lotId),
              eq(domainEvent.eventType, "bid.proxy_cancelled"),
            ),
          );
        expect(events).toHaveLength(1);
        expect(events[0]?.payload).toMatchObject({
          bidderUserId: ids.alice,
          reason: "account_suspended",
        });
      });

      it("lets the same standing maximum keep competing while the account is not suspended", async () => {
        expect((await alice(110, 500)).isOk()).toBe(true);

        const result = await bob(120);

        expect(result.isOk()).toBe(true);
        expect(await winnerId()).toBe(ids.alice);
      });
    });

    describe("KYC threshold", () => {
      it("refuses a single bid above the threshold from an unverified account with no exposure", async () => {
        const result = await alice(50_000);

        expect(result.isErr() && [result.error.status, result.error.code]).toEqual([
          402,
          "kyc_required",
        ]);
      });

      it("refuses a standing maximum above the threshold even when the opening bid is small", async () => {
        const result = await alice(110, 50_000);

        expect(result.isErr() && result.error.code).toBe("kyc_required");
      });

      it("accepts a bid and maximum that stay under the threshold", async () => {
        expect((await alice(110, 900)).isOk()).toBe(true);
      });

      it("does not count the account's own leading bid on the lot twice when its maximum is re-checked", async () => {
        expect((await alice(110, 900)).isOk()).toBe(true);

        const challenger = await bob(120);

        expect(challenger.isOk()).toBe(true);
        expect(await winnerId()).toBe(ids.alice);
      });

      it("counts the standing maximum on another lot, so maximums cannot be stepped around lot by lot", async () => {
        expect(
          (
            await service.placeBid({
              placedByUserId: ids.alice,
              buyerLegalEntityId: aliceLeId,
              lotId: otherLotId,
              amount: 110,
              maxAutoBidAmount: 800,
            })
          ).isOk(),
        ).toBe(true);

        const result = await alice(110, 800);

        expect(result.isErr() && result.error.code).toBe("kyc_required");
      });

      it("counts a scheduled absentee maximum on another lot as exposure", async () => {
        await db.insert(absenteeBid).values({
          lotId: otherLotId,
          userId: ids.alice,
          buyerLegalEntityId: aliceLeId,
          maxAmount: "900.00",
        });

        const result = await alice(110, 500);

        expect(result.isErr() && result.error.code).toBe("kyc_required");
      });

      it("does not count an absentee maximum on the lot being bid on twice", async () => {
        await db.insert(absenteeBid).values({
          lotId,
          userId: ids.alice,
          buyerLegalEntityId: aliceLeId,
          maxAmount: "900.00",
        });

        expect((await alice(110, 900)).isOk()).toBe(true);
      });
    });

    describe("absentee replay", () => {
      it("voids, and does not place, a scheduled absentee bid for a suspended account", async () => {
        const absenteeRepo = new DrizzleAbsenteeBidRepository(db);
        const repos = new DrizzleRepositoryFactory(db);
        const replay = new AbsenteeBidService(
          absenteeRepo,
          service as never,
          repos.root.lot,
          createDrizzleLegalEntityRepository(db),
          repos.root.bid,
          null,
          {} as never,
        );
        await db.insert(absenteeBid).values({
          lotId,
          userId: ids.alice,
          buyerLegalEntityId: aliceLeId,
          maxAmount: "500.00",
        });
        await writeBidUserProfile(db, ids.alice, { suspendedAt: new Date(), suspendedReason: "x" });

        await replay.replayScheduledForLot(lotId);

        const [row] = await db.select().from(absenteeBid).where(eq(absenteeBid.lotId, lotId));
        expect(row).toMatchObject({ status: "voided", cancellationReason: "account_suspended" });
        expect(await winnerId()).toBeNull();
      });
    });
  },
);
