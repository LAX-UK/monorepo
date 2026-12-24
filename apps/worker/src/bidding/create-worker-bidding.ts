import { webPublicCacheInvalidatorFromEnv } from "@auction/background-runtime";
import {
  AbsenteeBidService,
  BidPlacementLimitGuard,
  DEFAULT_BID_POLICY,
  type IBidPlacer,
  type INotificationOutboxService,
  LotEndedSellerNoticeStager,
  LotStrategyFactory,
  NotificationFactory,
  PublicPageCacheNotificationSender,
  SaleroomOnBlockPolicy,
  createBidPlacer,
} from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import {
  DrizzleAbsenteeBidRepository,
  DrizzleAntiShillingRepository,
  DrizzleLegalEntityMembershipReader,
  DrizzleLegalEntityReader,
  DrizzleLegalEntityRepository,
  DrizzleLotLifecycleSnapshotRepository,
  DrizzleLotSellerNoticeRecipientReader,
  DrizzleNotificationOutboxRepository,
  DrizzleSaleModeLookup,
  DrizzleSaleRepository,
  DrizzleSaleroomOnBlockReader,
  DrizzleSaleroomSessionLookup,
} from "@auction/persistence/repositories";
import type { Redis } from "ioredis";
import pino from "pino";
import type { WorkerEnv } from "../env.js";
import type { IWorkerDomainEventSink } from "../interfaces/worker-domain-event-sink.js";
import { WorkerLotLifecycleEventRecorder } from "../lifecycle/worker-lifecycle-event-recorder.js";
import { createWorkerBidAmountGuard } from "./create-worker-bid-amount-guard.js";
import {
  createWorkerBidAuthority,
  createWorkerBidEligibility,
  createWorkerBidIdentityEligibilityGate,
  createWorkerBiddingLimitGate,
} from "./create-worker-bid-eligibility.js";
import { WorkerBidLotLifecycleRecording } from "./worker-bid-lot-lifecycle-recording.js";
import {
  WorkerRedisBidNotificationSender,
  WorkerRedisCacheProvider,
  WorkerRedisIdempotencyStore,
} from "./worker-bidding-infra.js";
import { WorkerLotJobScheduler } from "./worker-lot-job-scheduler.js";

export type WorkerBiddingComposition = {
  ready: boolean;
  absenteeReplay: { replayScheduledForLot(lotId: string): Promise<void> } | null;
};

export type CreateWorkerBiddingCompositionInput = {
  env: WorkerEnv;
  db: Database;
  redis: Redis;
  repoFactory: IRepositoryFactory;
  domainEventSink: IWorkerDomainEventSink;
};

function toRuntimeBidPlacer(bidPlacer: ReturnType<typeof createBidPlacer>): IBidPlacer {
  return bidPlacer;
}

export function createWorkerBiddingComposition(
  input: CreateWorkerBiddingCompositionInput,
): WorkerBiddingComposition {
  const { db, redis, repoFactory, domainEventSink, env } = input;

  const lotJobs = new WorkerLotJobScheduler(redis);
  const cache = new WorkerRedisCacheProvider(redis);
  const publicPageLog = pino({ name: "web-public-cache" });
  // An absentee bid or a timed close run here changes the public lot and sale pages too.
  const notifications = new PublicPageCacheNotificationSender(
    new WorkerRedisBidNotificationSender(redis),
    webPublicCacheInvalidatorFromEnv(env),
    (err, lotId) => publicPageLog.warn({ err, lotId }, "web_public_cache_invalidate_failed"),
  );
  const idempotencyStore = new WorkerRedisIdempotencyStore(redis);
  const notificationFactory = new NotificationFactory();
  const outboxRepo = new DrizzleNotificationOutboxRepository(db);
  const notificationOutbox: INotificationOutboxService = {
    stageDispatch: async (stageInput, tx) => {
      await outboxRepo.stage(stageInput, tx);
    },
  };

  const legalEntities = new DrizzleLegalEntityRepository(
    new DrizzleLegalEntityReader(db),
    new DrizzleLegalEntityMembershipReader(db),
  );

  const identityEligibilityGate = createWorkerBidIdentityEligibilityGate(db, env);
  const bidAuthority = createWorkerBidAuthority(db);
  const biddingLimitGate = createWorkerBiddingLimitGate(db);
  const bidEligibility = createWorkerBidEligibility({
    db,
    env,
    identityEligibilityGate,
    bidAuthority,
    biddingLimitGate,
  });
  const lotLifecycleJournal = new WorkerLotLifecycleEventRecorder(
    domainEventSink,
    new DrizzleLotLifecycleSnapshotRepository(db),
  );
  const lotLifecycleRecording = new WorkerBidLotLifecycleRecording(lotLifecycleJournal);

  const amountGuard = createWorkerBidAmountGuard({ db, repoFactory, domainEventSink });

  const bidPlacer = createBidPlacer({
    repos: repoFactory,
    strategyFactory: new LotStrategyFactory(),
    cache,
    notifications,
    lotJobs,
    saleModeLookup: new DrizzleSaleModeLookup(db),
    saleroomSessionLookup: new DrizzleSaleroomSessionLookup(db),
    saleroomOnBlockPolicy: new SaleroomOnBlockPolicy(new DrizzleSaleroomOnBlockReader(db)),
    antiShillingGuard: new DrizzleAntiShillingRepository(db),
    domainEventSink,
    legalEntityRepository: legalEntities,
    idempotencyStore,
    bidEligibility,
    englishOnlyAuctions: env.ENGLISH_ONLY_AUCTIONS,
    lotLifecycleRecording,
    bidPolicy: DEFAULT_BID_POLICY,
    notificationOutbox,
    notificationFactory,
    saleRepo: new DrizzleSaleRepository(db),
    limitGuard: new BidPlacementLimitGuard(bidAuthority, biddingLimitGate),
    amountGuard,
    lotEndedSellerNotice: new LotEndedSellerNoticeStager(
      new DrizzleLotSellerNoticeRecipientReader(db),
      notificationFactory,
    ),
  });

  const absenteeReplay = new AbsenteeBidService(
    new DrizzleAbsenteeBidRepository(db),
    toRuntimeBidPlacer(bidPlacer),
    repoFactory.root.lot,
    legalEntities,
    repoFactory.root.bid,
    identityEligibilityGate,
    bidAuthority,
    biddingLimitGate,
  );

  return {
    ready: true,
    absenteeReplay: {
      replayScheduledForLot: (lotId) => absenteeReplay.replayScheduledForLot(lotId),
    },
  };
}
