import { LotEndedSellerNoticeStager } from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import type { TimedRunnerOptions } from "@auction/lot-lifecycle-app";
import type { IAntiShillingGuard } from "@auction/persistence/interfaces";
import type {
  ILotSellerNoticeRecipientReader,
  ISaleRepository,
} from "@auction/persistence/interfaces";
import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import type { ISaleroomSessionLookup } from "@auction/persistence/interfaces";
import type { IWatchlistRepository } from "@auction/persistence/interfaces";
import type { Bid, Lot } from "@auction/types";
import { vi } from "vitest";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { ICacheProvider } from "../interfaces/cache.js";
import type { INotificationOutboxService } from "../interfaces/notification-outbox.js";
import type { ILotNotificationSender, ILotOpenedNotifier } from "../interfaces/notifications.js";
import type { LotLifecycleRecording } from "../lot-lifecycle-recording.service.js";
import {
  ClerkLotOutcomeService,
  LotLifecycleNotificationCoordinator,
  LotLifecycleService,
  TimedLotTransitionRunner,
} from "../lot-lifecycle.service.js";
import type { NotificationDispatcher } from "../notification.dispatcher.js";
import { NotificationFactory } from "../notification.factory.js";
import {
  toLifecycleDomainEventSink,
  toLotLifecycleTransitionRecorder,
} from "./lifecycle-app-adapters.js";

export type LotLifecycleTestDeps = {
  repos: IRepositoryFactory;
  watchlist?: IWatchlistRepository | null;
  cache?: ICacheProvider | null;
  notificationDispatcher?: NotificationDispatcher | null;
  notificationFactory?: NotificationFactory;
  antiShillingGuard?: IAntiShillingGuard | null;
  domainEventSink?: IDomainEventSink | null;
  onLotActivated?: ((lotId: string) => Promise<void>) | null;
  runnerOptions?: TimedRunnerOptions;
  lotLifecycleRecording?: LotLifecycleRecording | null;
  lotNotifications?: ILotNotificationSender | null;
  lotOpened?: ILotOpenedNotifier | null;
  notificationOutbox?: INotificationOutboxService | null;
  saleroomSessionLookup?: ISaleroomSessionLookup | null;
  saleRepo?: ISaleRepository | null;
  /** Who hears about a lot ending for the selling account; default: entity "se-1" has person "s1". */
  sellerNoticeRecipients?: ILotSellerNoticeRecipientReader;
};

const DEFAULT_SELLER_NOTICE_RECIPIENTS: ILotSellerNoticeRecipientReader = {
  listSellerNoticeUserIds: async (entityId) => (entityId === "se-1" ? ["s1"] : []),
};

function createCoordinator(deps: LotLifecycleTestDeps, notificationFactory: NotificationFactory) {
  return new LotLifecycleNotificationCoordinator(
    deps.repos,
    deps.watchlist ?? null,
    deps.cache ?? null,
    deps.notificationDispatcher ?? null,
    notificationFactory,
    deps.lotNotifications ?? null,
    deps.notificationOutbox ?? null,
    deps.saleRepo ?? null,
    new LotEndedSellerNoticeStager(
      deps.sellerNoticeRecipients ?? DEFAULT_SELLER_NOTICE_RECIPIENTS,
      notificationFactory,
    ),
    deps.lotOpened ?? { notifyLotOpened: async () => undefined },
  );
}

export function createLotLifecycleTestStack(deps: LotLifecycleTestDeps): LotLifecycleService {
  const notificationFactory = deps.notificationFactory ?? new NotificationFactory();
  const notifications = createCoordinator(deps, notificationFactory);
  const clerkOutcomes = new ClerkLotOutcomeService(
    deps.repos,
    notifications,
    deps.antiShillingGuard ?? null,
    toLifecycleDomainEventSink(deps.domainEventSink),
    toLotLifecycleTransitionRecorder(deps.lotLifecycleRecording),
    "apps/api",
  );
  const timedRunner = new TimedLotTransitionRunner(
    deps.repos,
    notifications,
    clerkOutcomes,
    deps.saleroomSessionLookup ?? null,
    toLotLifecycleTransitionRecorder(deps.lotLifecycleRecording),
    deps.onLotActivated ?? null,
    deps.runnerOptions,
  );
  return new LotLifecycleService(clerkOutcomes, timedRunner);
}

export function bid(overrides: Partial<Bid> = {}): Bid {
  const now = new Date();
  const bidderId = overrides.bidderId ?? overrides.placedByUserId ?? "u1";
  return {
    id: "b1",
    lotId: "a1",
    bidderId,
    placedByUserId: bidderId,
    buyerLegalEntityId: overrides.buyerLegalEntityId ?? `${bidderId}-entity`,
    amount: "500.00",
    isWinning: true,
    isAutoBid: false,
    maxAutoBidAmount: null,
    createdAt: now,
    ...overrides,
  };
}

export function baseLot(overrides: Partial<Lot> = {}): Lot {
  const now = new Date();
  return {
    id: "a1",
    saleId: null,
    lotNumber: null,
    title: "Lot",
    description: null,
    medium: null,
    dimensions: null,
    images: [],
    categoryId: "c1000001-0000-4000-8000-000000000001",
    auctionType: "english",
    startingPrice: "100.00",
    reservePrice: "1000.00",
    buyNowPrice: null,
    currentPrice: "500.00",
    buyerPremiumRate: "0.25",
    minBidIncrement: "1.00",
    dutchDecrementAmount: null,
    dutchDecrementIntervalMs: 60_000,
    dutchLastDecrementAt: null,
    startTime: now,
    endTime: now,
    status: "active",
    winnerId: null,
    voidedReason: null,
    archivedSeller: false,
    sellerLegalEntityId: "se-1",
    createdAt: now,
    updatedAt: now,
    marketingDetails: {},
    ...overrides,
  };
}

export function createFactory(
  lots: import("@auction/persistence/interfaces").ILotRepository,
  bids: Partial<import("@auction/persistence/interfaces").IBidRepository>,
): IRepositoryFactory {
  const bidRepo = {
    clearWinningBid: vi.fn(),
    ...bids,
  } as unknown as import("@auction/persistence/interfaces").IBidRepository;
  const root = { lot: lots, bid: bidRepo };
  return {
    root,
    forConnection: () => root,
    forTransaction: () => ({ ...root, sale: {} as never, itemSubmission: {} as never }),
    runInTransaction: async <T>(fn: (r: typeof root, tx: Database) => Promise<T>) =>
      fn(root, {} as unknown as Database),
  };
}

export function createTimedRunnerStack(deps: LotLifecycleTestDeps) {
  const notificationFactory = deps.notificationFactory ?? new NotificationFactory();
  const notifications = createCoordinator(deps, notificationFactory);
  const clerkOutcomes = new ClerkLotOutcomeService(
    deps.repos,
    notifications,
    deps.antiShillingGuard ?? null,
    toLifecycleDomainEventSink(deps.domainEventSink),
    toLotLifecycleTransitionRecorder(deps.lotLifecycleRecording),
    "apps/api",
  );
  const timedRunner = new TimedLotTransitionRunner(
    deps.repos,
    notifications,
    clerkOutcomes,
    deps.saleroomSessionLookup ?? null,
    toLotLifecycleTransitionRecorder(deps.lotLifecycleRecording),
    deps.onLotActivated ?? null,
    deps.runnerOptions,
  );
  return { timedRunner, clerkOutcomes, notifications };
}

export function createClerkOutcomeStack(deps: LotLifecycleTestDeps) {
  const notificationFactory = deps.notificationFactory ?? new NotificationFactory();
  const notifications = createCoordinator(deps, notificationFactory);
  const clerkOutcomes = new ClerkLotOutcomeService(
    deps.repos,
    notifications,
    deps.antiShillingGuard ?? null,
    toLifecycleDomainEventSink(deps.domainEventSink),
    toLotLifecycleTransitionRecorder(deps.lotLifecycleRecording),
    "apps/api",
  );
  return { clerkOutcomes, notifications };
}

export function createNotificationCoordinatorStack(deps: LotLifecycleTestDeps) {
  const notificationFactory = deps.notificationFactory ?? new NotificationFactory();
  const notifications = createCoordinator(deps, notificationFactory);
  return notifications;
}
