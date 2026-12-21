import type { HomeQueueAges } from "@auction/persistence/interfaces";
import type { HomeQueueTones } from "@auction/validators";
import { navQueueTones } from "./home-summary/nav-queue-tones.js";

import { ADMIN_NAV_COUNT_KEYS, type AdminNavCountKey } from "./admin-nav-count-keys.js";

export { ADMIN_NAV_COUNT_KEYS, type AdminNavCountKey };

/**
 * The shared nav counts. A counter that could not be read is `null`, never 0: the menu draws no
 * badge for it and Home marks its queue unavailable.
 */
export type AdminNavCounts = {
  [K in AdminNavCountKey]: number | null;
} & {
  /** The tone each queue's badge is drawn in; the same one its Needs you row has. */
  tones?: HomeQueueTones;
};

export type AdminNavCountsDeps = {
  getSubmissionsPending: () => Promise<number>;
  getArtistsPending: () => Promise<number>;
  getConditionReportsPending: () => Promise<number>;
  getManualReviewCount: () => Promise<number>;
  getOnboardingIssuesTotal: () => Promise<number>;
  getLotFulfilmentPending: () => Promise<number>;
  getCollectionsToHandOver: () => Promise<number>;
  getWithdrawalsPending: () => Promise<number>;
  getDisputesOpen: () => Promise<number>;
  getPayoutsFailed: () => Promise<number>;
  getSaleroomLiveCount: () => Promise<number>;
  getInvitationsPending: () => Promise<number>;
  getDraftSalesNeedingSetup: () => Promise<number>;
  getDraftLotsMissingPhotos: () => Promise<number>;
  getAmlScreeningsPending: () => Promise<number>;
  getSourceOfFundsPending: () => Promise<number>;
  getTelephoneBookingsPending: () => Promise<number>;
  getLegalEntityStripeRequirements: () => Promise<number>;
  getFailedJobsNeedsReview: () => Promise<number>;
  /**
   * How long the work in the age-tracked queues has waited, so the menu can be told the tone each
   * Needs you row has. Optional: without it those queues are neutral, as on Home.
   */
  getQueueAges?: (now: Date) => Promise<HomeQueueAges>;
  now?: () => Date;
};

const NAV_COUNTS_CACHE_KEY = "admin:nav-counts:v4";

const LOADERS: Record<AdminNavCountKey, keyof AdminNavCountsDeps> = {
  submissionsPending: "getSubmissionsPending",
  artistsPending: "getArtistsPending",
  conditionReportsPending: "getConditionReportsPending",
  manualReviewCount: "getManualReviewCount",
  onboardingIssuesTotal: "getOnboardingIssuesTotal",
  lotFulfilmentPending: "getLotFulfilmentPending",
  collectionsToHandOver: "getCollectionsToHandOver",
  withdrawalsPending: "getWithdrawalsPending",
  disputesOpen: "getDisputesOpen",
  payoutsFailed: "getPayoutsFailed",
  saleroomLiveCount: "getSaleroomLiveCount",
  invitationsPending: "getInvitationsPending",
  draftSalesNeedingSetup: "getDraftSalesNeedingSetup",
  draftLotsMissingPhotos: "getDraftLotsMissingPhotos",
  amlScreeningsPending: "getAmlScreeningsPending",
  sourceOfFundsPending: "getSourceOfFundsPending",
  telephoneBookingsPending: "getTelephoneBookingsPending",
  legalEntityStripeRequirementsCount: "getLegalEntityStripeRequirements",
  failedJobsNeedsReview: "getFailedJobsNeedsReview",
};

/**
 * Nav badge counts for the admin sidebar.
 *
 * **Caching strategy:**
 * - 30-second TTL on Redis (configurable via constructor)
 * - Best-effort: failures fall through to fresh data
 *
 * **Cache invalidation:**
 * - TTL-based expiration is the primary mechanism
 * - For immediate consistency after mutations, call `invalidateCache()`
 * - Typical stale window: 0–30s (acceptable for badge counts)
 *
 * **Monitoring:**
 * - A counter that fails is `null` (never 0), so its badge is left out rather than shown as nothing waiting
 * - Console warnings emitted for fetch failures in development
 */
export class AdminNavCountsService {
  constructor(
    private readonly deps: AdminNavCountsDeps,
    private readonly cache?: import("../interfaces/cache.js").ICacheProvider,
    private readonly cacheTtlSec = 30,
  ) {}

  /** Invalidate the cached nav counts (call after mutations that affect badge counts). */
  async invalidateCache(): Promise<void> {
    if (!this.cache) return;
    try {
      await this.cache.del(NAV_COUNTS_CACHE_KEY);
    } catch {
      // Del failure is non-critical; counts will TTL naturally
    }
  }

  async getCounts(): Promise<AdminNavCounts> {
    if (this.cache) {
      try {
        const cached = await this.cache.get(NAV_COUNTS_CACHE_KEY);
        if (cached != null) return JSON.parse(cached) as AdminNavCounts;
      } catch {
        // Cache read failure — fall through to loader.
      }
    }

    const value = await this.loadCounts();

    if (this.cache) {
      try {
        await this.cache.set(NAV_COUNTS_CACHE_KEY, JSON.stringify(value), this.cacheTtlSec);
      } catch {
        // Cache write failure — still return fresh counts.
      }
    }

    return value;
  }

  private async loadCounts(): Promise<AdminNavCounts> {
    const count = async (key: AdminNavCountKey): Promise<number | null> => {
      const loader = this.deps[LOADERS[key]] as () => Promise<number>;
      try {
        return await loader();
      } catch (err) {
        console.warn(`[AdminNavCountsService] ${key} failed:`, err);
        return null;
      }
    };
    const values = await Promise.all(ADMIN_NAV_COUNT_KEYS.map(count));
    const counts = Object.fromEntries(
      ADMIN_NAV_COUNT_KEYS.map((key, i) => [key, values[i] ?? null]),
    ) as Record<AdminNavCountKey, number | null>;

    const now = (this.deps.now ?? (() => new Date()))();
    const ages = await this.deps.getQueueAges?.(now).catch(() => ({}) as HomeQueueAges);
    return { ...counts, tones: navQueueTones(counts, ages ?? {}, now) };
  }
}
