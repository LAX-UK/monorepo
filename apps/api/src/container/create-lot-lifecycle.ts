import { LotEndedSellerNoticeStager, createAbsenteeReplayBacklog } from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import {
  ClerkLotOutcomeService,
  LotLifecycleService,
  SaleLifecycleService,
  TimedLotTransitionRunner,
} from "@auction/lot-lifecycle-app";
import { captureBackgroundError } from "@auction/observability";
import {
  DrizzleAbsenteeBidRepository,
  DrizzleLotSellerNoticeRecipientReader,
} from "@auction/persistence/repositories";
import { RedisNotificationSender } from "../infrastructure/redis-notification.sender.js";
import {
  toLifecycleDomainEventSink,
  toLotLifecycleTransitionRecorder,
} from "../services/lot-lifecycle/lifecycle-app-adapters.js";
import { LotLifecycleNotificationCoordinator } from "../services/lot-lifecycle/lot-lifecycle-notification.coordinator.js";
import type { ContainerInfra } from "./create-infra.js";
import type { ContainerPlatformServices } from "./create-platform-services.js";
import type { ContainerRepositories } from "./create-repositories.js";

/** Mutable hook bag: `onLotActivated` is assigned later (bidding phase) so that
 * lot activation can replay scheduled absentee bids without a construction cycle. */
export type LotLifecycleHooks = { onLotActivated: ((lotId: string) => Promise<void>) | null };

export type ContainerLotLifecycle = {
  lotLifecycleHooks: LotLifecycleHooks;
  lotLifecycleService: LotLifecycleService;
  saleLifecycleService: SaleLifecycleService;
};

export type CreateLotLifecycleInput = {
  db: Database;
  infra: ContainerInfra;
  repos: ContainerRepositories;
  platform: ContainerPlatformServices;
};

export function createLotLifecycle(input: CreateLotLifecycleInput): ContainerLotLifecycle {
  const { db, infra, repos, platform } = input;
  const { cache } = infra;
  const {
    repoFactory,
    watchlistRepo,
    antiShillingGuard,
    saleroomSessionLookup,
    saleRepo,
    lotRepo,
  } = repos;
  const {
    notificationDispatcher,
    notificationFactory,
    domainEventSink,
    lotLifecycleRecording,
    notificationService,
    notificationOutboxService,
  } = platform;

  const lotLifecycleHooks: LotLifecycleHooks = {
    onLotActivated: null,
  };

  const lotLifecycleNotifications = new LotLifecycleNotificationCoordinator(
    repoFactory,
    watchlistRepo,
    cache,
    notificationDispatcher,
    notificationFactory,
    notificationService,
    notificationOutboxService,
    saleRepo,
    new LotEndedSellerNoticeStager(
      new DrizzleLotSellerNoticeRecipientReader(db),
      notificationFactory,
    ),
    new RedisNotificationSender(infra.redis),
  );

  const lifecycleDomainSink = toLifecycleDomainEventSink(domainEventSink);
  const lifecycleTransitionRecorder = toLotLifecycleTransitionRecorder(lotLifecycleRecording);

  const clerkLotOutcomeService = new ClerkLotOutcomeService(
    repoFactory,
    lotLifecycleNotifications,
    antiShillingGuard,
    lifecycleDomainSink,
    lifecycleTransitionRecorder,
    "apps/api",
  );

  const timedLotTransitionRunner = new TimedLotTransitionRunner(
    repoFactory,
    lotLifecycleNotifications,
    clerkLotOutcomeService,
    saleroomSessionLookup,
    lifecycleTransitionRecorder,
    async (lotId: string) => {
      await lotLifecycleHooks.onLotActivated?.(lotId);
    },
    {
      maximumBacklog: createAbsenteeReplayBacklog(new DrizzleAbsenteeBidRepository(db)),
      reportFault: ({ step, lotId, error }) => {
        console.error(`[lot-lifecycle] ${step} failed`, { lotId, error });
        captureBackgroundError("lot-lifecycle", error, {
          tags: { step },
          extra: { lotId },
          fingerprint: ["lot-lifecycle", step, lotId ?? "-"],
        });
      },
    },
  );

  const lotLifecycleService = new LotLifecycleService(
    clerkLotOutcomeService,
    timedLotTransitionRunner,
  );

  const saleLifecycleService = new SaleLifecycleService(saleRepo, lotRepo);

  return {
    lotLifecycleHooks,
    lotLifecycleService,
    saleLifecycleService,
  };
}
