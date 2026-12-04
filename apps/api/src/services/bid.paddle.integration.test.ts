import {
  type ISalePaddleEnsurer,
  NO_LOT_ENDED_SELLER_NOTICE,
  PostCommitSalePaddleEnsurer,
} from "@auction/bidding-runtime";
import { createDb } from "@auction/db";
import {
  bid,
  bidIdentityDirectory,
  bidUserProfile,
  domainEvent,
  legalEntity,
  legalEntityMember,
  lot,
  sale,
  salePaddle,
  saleRegistration,
} from "@auction/db/schema";
import {
  DrizzleBidderPaddleReader,
  DrizzleKycRepository,
  DrizzleLotRepository,
  DrizzleRepositoryFactory,
  DrizzleSaleModeLookup,
  createDrizzleLegalEntityRepository,
} from "@auction/persistence/repositories";
import { and, eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBidEligibilityForTest } from "../container/create-bid-eligibility.js";
import { createSalePaddleEnsurer } from "../container/create-sale-paddle-ensurer.js";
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
import { listPublicBidHistory } from "./lot/lot-public-api.js";
import type { LotServiceDeps } from "./lot/lot-types.js";
import { NotificationFactory } from "./notification.factory.js";
import { NotificationService } from "./notification.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const KYC_THRESHOLD = 1000;
const BURST = 20;

const uuidFor = (n: number) => `dddddddd-dddd-4ddd-8ddd-${n.toString(16).padStart(12, "0")}`;

describe.skipIf(!HAS_DB)(
  "Sale paddles after the first bid: the bid history shows a masked paddle (integration)",
  () => {
    const ids = {
      seller: "bidpad_seller_u",
      alice: "bidpad_alice_u",
      bob: "bidpad_bob_u",
      carol: "bidpad_carol_u",
    };
    const burst = Array.from({ length: BURST }, (_, i) => ({
      userId: `bidpad_burst_${i}_u`,
      entityId: uuidFor(0x100 + i),
    }));
    const userIds = [...Object.values(ids), ...burst.map((b) => b.userId)];
    const sellerLeId = uuidFor(1);
    const aliceLeId = uuidFor(2);
    const bobLeId = uuidFor(3);
    const carolLeId = uuidFor(4);
    const entityIds = [sellerLeId, aliceLeId, bobLeId, carolLeId, ...burst.map((b) => b.entityId)];
    const saleId = "88888888-8888-4888-8888-888888888881";
    const roomSaleId = "88888888-8888-4888-8888-888888888882";
    const saleIds = [saleId, roomSaleId];
    const lotId = "77777777-7777-4777-8777-777777777771";
    const roomLotId = "77777777-7777-4777-8777-777777777772";
    const lotIds = [lotId, roomLotId];

    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const repos = new DrizzleRepositoryFactory(db);
    const legalEntityRepository = createDrizzleLegalEntityRepository(db);
    const kycGate = new KycGateService(new DrizzleKycRepository(db), KYC_THRESHOLD, "GBP");
    const kycService = Object.assign(kycGate, {
      isConfigured: () => true,
    }) as unknown as IKycService;
    const failures = { log: { error: vi.fn() }, captureMessage: vi.fn() };
    const events = new DomainEventSink(new DomainEventPublisher(), db);
    const historyChanged = vi.fn().mockResolvedValue(undefined);

    /** The bid placer wired the way the container wires it, around the given paddle giver. */
    function bidServiceWith(paddles: ISalePaddleEnsurer) {
      return new BidService({
        repos,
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
        legalEntityRepository,
        domainEventSink: events,
        saleModeLookup: new DrizzleSaleModeLookup(db),
        bidEligibility: createBidEligibilityForTest(db, { kycService }),
        paddles,
      });
    }

    // Rebuilt for each test: the giver remembers who holds a paddle, and each test starts afresh.
    let ensurer: ReturnType<typeof createSalePaddleEnsurer>;
    let service: BidService;

    async function cleanup(): Promise<void> {
      const registrations = await db
        .select({ id: saleRegistration.id })
        .from(saleRegistration)
        .where(inArray(saleRegistration.saleId, saleIds));
      await db
        .delete(domainEvent)
        .where(inArray(domainEvent.aggregateId, [...lotIds, ...registrations.map((r) => r.id)]));
      await db.delete(bid).where(inArray(bid.lotId, lotIds));
      await db.delete(lot).where(inArray(lot.id, lotIds));
      await db.delete(sale).where(inArray(sale.id, saleIds));
      await db.delete(legalEntityMember).where(inArray(legalEntityMember.legalEntityId, entityIds));
      await db.delete(legalEntity).where(inArray(legalEntity.id, entityIds));
      await db.delete(bidUserProfile).where(inArray(bidUserProfile.userId, userIds));
      await db.delete(bidIdentityDirectory).where(inArray(bidIdentityDirectory.subjectId, userIds));
      await deleteIdentityUserFixtures(db, userIds);
    }

    beforeEach(async () => {
      historyChanged.mockClear();
      ensurer = createSalePaddleEnsurer({ db, events, failures, refresh: { historyChanged } });
      service = bidServiceWith(ensurer);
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
      const accounts: Array<[string, string, "owner" | "buyer_agent"]> = [
        [sellerLeId, ids.seller, "owner"],
        [aliceLeId, ids.alice, "owner"],
        [bobLeId, ids.bob, "owner"],
        // Buyer agents must register and be approved before they bid.
        [carolLeId, ids.carol, "buyer_agent"],
        ...burst.map((b): [string, string, "owner"] => [b.entityId, b.userId, "owner"]),
      ];
      await db.insert(legalEntity).values(
        accounts.map(([id, owner]) => ({
          id,
          displayName: owner,
          kind: "individual" as const,
          subkind: "private_collector" as const,
          createdByUserId: owner,
          status: "approved" as const,
        })),
      );
      await db.insert(legalEntityMember).values(
        accounts.map(([legalEntityId, userId, role]) => ({
          legalEntityId,
          userId,
          role,
          acceptedAt: t,
        })),
      );
      await db.insert(sale).values(
        [
          [saleId, "online"],
          [roomSaleId, "onsite"],
        ].map(([id, deliveryMode]) => ({
          id: id as string,
          title: "Paddle sale",
          startTime: new Date(t.getTime() - 86_400_000),
          endTime: new Date(t.getTime() + 86_400_000),
          createdByLegalEntityId: sellerLeId,
          deliveryMode: deliveryMode as "online" | "onsite",
          status: "active" as const,
        })),
      );
      await db.insert(lot).values(
        [
          [lotId, saleId],
          [roomLotId, roomSaleId],
        ].map(([id, lotSaleId]) => ({
          id: id as string,
          saleId: lotSaleId as string,
          sellerLegalEntityId: sellerLeId,
          title: "Paddle lot",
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

    afterEach(async () => {
      await ensurer.drain();
      await cleanup();
    });

    const place = (
      svc: BidService,
      userId: string,
      buyerLegalEntityId: string,
      amount: number,
      onLot = lotId,
    ) => svc.placeBid({ placedByUserId: userId, buyerLegalEntityId, lotId: onLot, amount });

    const registrationsOf = () =>
      db.select().from(saleRegistration).where(eq(saleRegistration.saleId, saleId));

    const ledgerOf = () => db.select().from(salePaddle).where(eq(salePaddle.saleId, saleId));

    /** The history another bidder reads, and the one the bidder reads of their own bids. */
    async function historyFor(viewerId: string) {
      const deps = {
        lotRepo: new DrizzleLotRepository(db),
        bids: repos.root.bid,
        bidderPaddles: new DrizzleBidderPaddleReader(db),
      } as unknown as LotServiceDeps;
      const result = await listPublicBidHistory(deps, {
        lotId,
        viewerId,
        limitQuery: undefined,
      });
      if (result.kind !== "ok") throw new Error("history not found");
      return result.data.entries;
    }

    it("gives a private collector a paddle right after their first bid, and the history shows its last two digits", async () => {
      expect((await place(service, ids.alice, aliceLeId, 110)).isOk()).toBe(true);
      await ensurer.drain();

      const [registration] = await registrationsOf();
      expect(registration).toMatchObject({
        userId: ids.alice,
        buyerLegalEntityId: aliceLeId,
        status: "approved",
        origin: "automatic",
        paddleNumber: 100,
        checkedInAt: null,
        bidLimit: null,
        decidedByUserId: null,
      });
      expect((await ledgerOf()).map((r) => r.paddleNumber)).toEqual([100]);

      // Another bidder reads the paddle's last two digits, and the bidder reads "you".
      const asBob = await historyFor(ids.bob);
      expect(asBob).toHaveLength(1);
      expect(asBob[0]).toMatchObject({ paddleEnding: "00", isViewer: false });
      const asAlice = await historyFor(ids.alice);
      expect(asAlice[0]).toMatchObject({ paddleEnding: "00", isViewer: true });
    });

    it("tells open pages to read the lot's history again once the paddle exists", async () => {
      await place(service, ids.alice, aliceLeId, 110);
      await ensurer.drain();

      expect(historyChanged).toHaveBeenCalledExactlyOnceWith(lotId);
      // The read the page then makes already carries the paddle.
      expect((await historyFor(ids.bob))[0]?.paddleEnding).toBe("00");
    });

    it("tells no one when the bidder already held a paddle", async () => {
      await place(service, ids.alice, aliceLeId, 110);
      await ensurer.drain();
      historyChanged.mockClear();

      await place(service, ids.alice, aliceLeId, 130);
      await ensurer.drain();

      expect(historyChanged).not.toHaveBeenCalled();
      expect(await registrationsOf()).toHaveLength(1);
    });

    it("records the assignment as an automatic paddle, and publishes no registration decision", async () => {
      await place(service, ids.alice, aliceLeId, 110);
      await ensurer.drain();

      const [registration] = await registrationsOf();
      const recorded = await db
        .select({ eventType: domainEvent.eventType, payload: domainEvent.payload })
        .from(domainEvent)
        .where(eq(domainEvent.aggregateId, registration?.id ?? ""));
      expect(recorded.map((e) => e.eventType)).toEqual(["sale_registration.paddle_assigned"]);
      expect(recorded[0]?.payload).toMatchObject({ trigger: "automatic", paddleNumber: 100 });
    });

    it("keeps the same paddle on later bids and gives the next bidder the next number", async () => {
      await place(service, ids.alice, aliceLeId, 110);
      await ensurer.drain();
      await place(service, ids.bob, bobLeId, 120);
      await ensurer.drain();
      await place(service, ids.alice, aliceLeId, 130);
      await ensurer.drain();

      const rows = await registrationsOf();
      expect(rows.map((r) => [r.userId, r.paddleNumber]).sort()).toEqual([
        [ids.alice, 100],
        [ids.bob, 101],
      ]);
    });

    it("does not change who may bid or how much: no limit is set, and a large bid still passes", async () => {
      expect((await place(service, ids.alice, aliceLeId, 900)).isOk()).toBe(true);
      await ensurer.drain();
      const [registration] = await registrationsOf();
      expect(registration?.bidLimit).toBeNull();
      // The identity threshold still applies exactly as before.
      const refused = await place(service, ids.bob, bobLeId, 50_000);
      expect(refused.isErr() && refused.error.code).toBe("kyc_required");
    });

    it("gives one row and one paddle to simultaneous bids from one bidder", async () => {
      await Promise.all(Array.from({ length: 5 }, () => place(service, ids.alice, aliceLeId, 110)));
      await ensurer.drain();

      expect(await registrationsOf()).toHaveLength(1);
      expect(await ledgerOf()).toHaveLength(1);
    }, 60_000);

    it("gives every first-time bidder a paddle by their next bid, however the first attempts fared", async () => {
      // Bids on one lot queue on its lock and each holds a connection while it waits, so the
      // first bids go in a few at a time, as a five-connection process would take them.
      const wave = 4;
      for (let from = 0; from < BURST; from += wave) {
        await Promise.all(
          burst
            .slice(from, from + wave)
            .map((b, i) => place(service, b.userId, b.entityId, 110 + (from + i) * 10)),
        );
      }
      await ensurer.drain();

      // A bidder whose attempt found the sale busy, or was dropped, is given theirs by their next bid.
      for (const [i, b] of burst.entries()) {
        await place(service, b.userId, b.entityId, 400 + i * 10);
        await ensurer.drain();
      }
      const rows = await registrationsOf();
      expect(rows).toHaveLength(BURST);
      const held = rows.map((r) => r.paddleNumber);
      expect(held.every((n) => n != null)).toBe(true);
      expect(new Set(held).size).toBe(BURST);
      expect(rows.every((r) => r.origin === "automatic")).toBe(true);
    }, 120_000);

    it("does not starve the pool: twenty paddle requests at once leave room for the next bid", async () => {
      for (const b of burst) {
        // Not awaited, as in a bid: the call returns before any database work.
        ensurer.ensure({
          userId: b.userId,
          buyerLegalEntityId: b.entityId,
          saleId,
          lotId,
        });
      }

      const result = await place(service, ids.alice, aliceLeId, 110);
      await ensurer.drain();

      expect(result.isOk()).toBe(true);
      const held = (await registrationsOf()).map((r) => r.paddleNumber);
      expect(new Set(held).size).toBe(held.length);
    }, 60_000);

    it("never makes a registration where registration is required", async () => {
      // A buyer agent is refused, as before, and no automatic row appears for them.
      const agent = await place(service, ids.carol, carolLeId, 110);
      expect(agent.isErr()).toBe(true);
      // Nor in a sale that takes no web bids: every bidder registers there.
      const room = await place(service, ids.alice, aliceLeId, 110, roomLotId);
      expect(room.isErr()).toBe(true);
      await ensurer.drain();

      const rows = await db
        .select()
        .from(saleRegistration)
        .where(inArray(saleRegistration.saleId, saleIds));
      expect(rows).toHaveLength(0);
    });

    it("never overrides a registration staff declined: the bid is refused, the row untouched", async () => {
      await db.insert(saleRegistration).values({
        saleId,
        userId: ids.carol,
        buyerLegalEntityId: carolLeId,
        status: "rejected",
      });

      const result = await place(service, ids.carol, carolLeId, 110);
      await ensurer.drain();

      expect(result.isErr()).toBe(true);
      const rows = await registrationsOf();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        status: "rejected",
        origin: "requested",
        paddleNumber: null,
      });
    });

    it("places the bid at once however slow the paddle is, and gives it when it finishes", async () => {
      let release: () => void = () => {};
      const slow = new PostCommitSalePaddleEnsurer(
        {
          assign: () =>
            new Promise<undefined>((resolve) => {
              release = () => resolve(undefined);
            }),
        },
        { failed: vi.fn(), dropped: vi.fn() },
      );

      const result = await place(bidServiceWith(slow), ids.alice, aliceLeId, 110);

      // The bid is saved and returned while the paddle step is still running.
      expect(result.isOk()).toBe(true);
      expect(await registrationsOf()).toHaveLength(0);
      release();
      await slow.drain();
    });

    it("places the bid when the paddle cannot be given, which then reads as a bidder with no paddle", async () => {
      const failed = vi.fn();
      const broken = new PostCommitSalePaddleEnsurer(
        {
          assign: async () => {
            throw new Error("connection reset");
          },
        },
        { failed, dropped: vi.fn() },
      );

      const result = await place(bidServiceWith(broken), ids.alice, aliceLeId, 110);
      await broken.drain();

      expect(result.isOk()).toBe(true);
      expect(failed).toHaveBeenCalledOnce();
      expect(await registrationsOf()).toHaveLength(0);
      const [entry] = await historyFor(ids.bob);
      expect(entry).toMatchObject({ paddleEnding: null });
      expect(
        await db
          .select({ id: bid.id })
          .from(bid)
          .where(and(eq(bid.lotId, lotId), eq(bid.bidderId, ids.alice))),
      ).toHaveLength(1);
    });
  },
);
