import { vi } from "vitest";
import {
  type CreateUserRouteServicesInput,
  createUserRouteServices,
} from "../container/create-user-route-services.js";
import type { UserRouteServices } from "../services/interfaces/user-routes/index.js";

export function createTestUserRouteServicesInput(
  overrides: Partial<CreateUserRouteServicesInput> = {},
): CreateUserRouteServicesInput {
  return {
    env: { WEB_ORIGIN: "https://test.lax.bid", LAX_BID_LEGAL_NAME: "London Auction Xchange LTD" },
    bidPortfolioReader: { loadForPerson: vi.fn() },
    recordPeople: { namesFor: vi.fn(async () => new Map<string, string>()) },
    lotFulfilmentRepository: { statusesForLots: vi.fn(async () => new Map()) },
    paymentGroupFacts: { processingForPayments: vi.fn(async () => new Map()) },
    personalLegalEntityResolver: {
      resolveForUser: vi.fn(async () => ({ id: "personal-1" })),
    } as never,
    identityTimeZone: { setSubjectTimeZone: vi.fn(), reportSubjectDeviceZone: vi.fn() },
    lotViewerState: { forLot: vi.fn(), forLots: vi.fn() },
    paymentEligibility: { check: vi.fn(async () => ({ kind: "payable" as const })) },
    sourceOfFundsRepository: { findPendingForUser: vi.fn(async () => null) },
    settlementCompliance: null,
    auctionsSignInDetails: { save: vi.fn(async () => undefined) },
    categoryInterestsEligibilityReader: {
      getProfile: vi.fn(),
    } as never,
    categoryInterestsRepository: {
      getForUser: vi.fn(),
      replace: vi.fn(),
      replaceAndComplete: vi.fn(),
    } as never,
    accountOnboardingService: { getStatus: vi.fn(), complete: vi.fn() } as never,
    accountOnboardingGate: { isComplete: vi.fn(async () => true), invalidate: vi.fn() } as never,
    marketingEventService: { emit: vi.fn(), enqueue: vi.fn() } as never,
    attributionStore: { get: vi.fn(), put: vi.fn(), delete: vi.fn() } as never,
    marketingAttributionEnabled: false,
    watchlistReminders: {
      listForUser: vi.fn(async () => []),
      set: vi.fn(async () => null),
      clear: vi.fn(),
      listPending: vi.fn(async () => []),
      markSent: vi.fn(async () => true),
      isBiddingElsewhere: vi.fn(async () => false),
    },
    userService: { listPublicArtists: vi.fn(), getById: vi.fn() } as never,
    mediaUrlResolver: { resolve: vi.fn(async (x: string | null) => x) } as never,
    conditionReportService: { listForBuyer: vi.fn() } as never,
    userDashboardReadService: {
      listBidsForUser: vi.fn(),
      listWatchlistForUser: vi.fn(),
    } as never,
    lotService: { list: vi.fn(async () => []), getById: vi.fn() } as never,
    paymentBuyerService: {
      listMyPaymentsForBuyerApi: vi.fn(async () => ({ data: [] })),
      listEntityPaymentsForBuyerApi: vi.fn(async () => ({ data: [] })),
      getBuyerComplianceGateStatus: vi.fn(async () => ({ status: "clear" })),
    } as never,
    mediaAssetEnricher: {} as never,
    saleService: { findByIds: vi.fn(async () => []) } as never,
    watchlistService: {
      listIds: vi.fn(),
      addWithMarketingEvent: vi.fn(),
      removeWithMarketingEvent: vi.fn(),
    } as never,
    artistWatchlistService: { list: vi.fn(), add: vi.fn(), remove: vi.fn() } as never,
    savedSearchService: { list: vi.fn(), create: vi.fn(), remove: vi.fn() } as never,
    notificationQueryService: {
      listForUserFiltered: vi.fn(),
      markManyRead: vi.fn(),
      archive: vi.fn(),
      markRead: vi.fn(),
      markAllRead: vi.fn(),
    } as never,
    notificationAccountMuteService: { list: vi.fn(), mute: vi.fn(), unmute: vi.fn() },
    vapidPublicKey: null,
    pushSubscriptionRepository: {
      findByUser: vi.fn(async () => []),
      create: vi.fn(),
      deleteByEndpoint: vi.fn(),
    } as never,
    notificationPreferenceRepository: { getForUser: vi.fn(), upsert: vi.fn() } as never,
    uiPreferenceService: {
      getForUser: vi.fn(),
      patch: vi.fn(),
      resetLayoutDefaults: vi.fn(),
    } as never,
    profileService: { getProfile: vi.fn(), updateProfile: vi.fn() } as never,
    addressService: {
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      setDefault: vi.fn(),
    } as never,
    sessionRevocation: {
      listForUser: vi.fn(),
      deleteSessionForUser: vi.fn(),
      getSessionIdForCookieToken: vi.fn(),
      revokeAllForUserExcept: vi.fn(),
    } as never,
    authAuditPublisher: { publish: vi.fn(async () => {}) } as never,
    twoFactorRequirement: { readMyRequirement: vi.fn() },
    staffInvitationAccept: { accept: vi.fn() },
    requireBuyingAccount: async (_c, next) => {
      await next();
    },
    ...overrides,
  };
}

export function createTestUserRouteServices(
  overrides: Partial<CreateUserRouteServicesInput> = {},
): UserRouteServices {
  return createUserRouteServices(createTestUserRouteServicesInput(overrides));
}
