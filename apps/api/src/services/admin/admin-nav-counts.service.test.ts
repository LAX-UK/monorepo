import { describe, expect, it, vi } from "vitest";
import {
  ADMIN_NAV_COUNT_KEYS,
  type AdminNavCountsDeps,
  AdminNavCountsService,
} from "./admin-nav-counts.service.js";

function deps(overrides: Partial<AdminNavCountsDeps> = {}): AdminNavCountsDeps {
  const zero = async () => 0;
  return {
    getSubmissionsPending: zero,
    getArtistsPending: zero,
    getConditionReportsPending: zero,
    getManualReviewCount: zero,
    getOnboardingIssuesTotal: zero,
    getLotFulfilmentPending: zero,
    getCollectionsToHandOver: zero,
    getWithdrawalsPending: zero,
    getDisputesOpen: zero,
    getPayoutsFailed: zero,
    getSaleroomLiveCount: zero,
    getInvitationsPending: zero,
    getDraftSalesNeedingSetup: zero,
    getDraftLotsMissingPhotos: zero,
    getAmlScreeningsPending: zero,
    getSourceOfFundsPending: zero,
    getTelephoneBookingsPending: zero,
    getLegalEntityStripeRequirements: zero,
    getFailedJobsNeedsReview: zero,
    ...overrides,
  };
}

describe("AdminNavCountsService failed jobs", () => {
  it("returns the Failed jobs count with the rest of the shared counts", async () => {
    const service = new AdminNavCountsService(deps({ getFailedJobsNeedsReview: async () => 12 }));
    expect((await service.getCounts()).failedJobsNeedsReview).toBe(12);
  });

  it("returns null, never 0, for the one count that fails, and still answers the rest", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const service = new AdminNavCountsService(
      deps({
        getFailedJobsNeedsReview: async () => {
          throw new Error("db down");
        },
        getDisputesOpen: async () => 2,
      }),
    );
    const counts = await service.getCounts();
    expect(counts.failedJobsNeedsReview).toBeNull();
    expect(counts.disputesOpen).toBe(2);
    expect(counts.payoutsFailed).toBe(0);
  });

  it("returns every key of the registry's list and nothing else", async () => {
    const counts = await new AdminNavCountsService(deps()).getCounts();
    expect(Object.keys(counts).filter((k) => k !== "tones")).toEqual([...ADMIN_NAV_COUNT_KEYS]);
  });
});

describe("AdminNavCountsService tones", () => {
  const NOW = new Date("2026-12-21T09:30:00Z");
  const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

  it("tells the menu the tone each Needs you row has: manual review amber past 48 hours", async () => {
    const service = new AdminNavCountsService(
      deps({
        getManualReviewCount: async () => 31,
        getAmlScreeningsPending: async () => 4,
        getDisputesOpen: async () => 2,
        getPayoutsFailed: async () => 1,
        now: () => NOW,
        getQueueAges: async () => ({
          manual_review: { oldestAt: hoursAgo(6 * 24), dueAt: null, pastDeadline: 0 },
          disputes: { oldestAt: hoursAgo(10), dueAt: hoursAgo(1), pastDeadline: 1 },
          failed_payouts: { oldestAt: hoursAgo(1), dueAt: null, pastDeadline: 0 },
        }),
      }),
    );
    const { tones } = await service.getCounts();
    expect(tones).toMatchObject({
      manual_review: "warning",
      // Red only once a reply-by has passed.
      disputes: "danger",
      failed_payouts: "danger",
      // AML has no deadline and no target: neutral, not red.
      aml: "neutral",
    });
  });

  it("keeps disputes neutral until a reply-by has passed, and leaves out queues with no work", async () => {
    const service = new AdminNavCountsService(
      deps({
        getDisputesOpen: async () => 2,
        now: () => NOW,
        getQueueAges: async () => ({
          disputes: { oldestAt: hoursAgo(10), dueAt: null, pastDeadline: 0 },
        }),
      }),
    );
    const { tones } = await service.getCounts();
    expect(tones?.disputes).toBe("neutral");
    expect(tones).not.toHaveProperty("manual_review");
  });

  it("is neutral where the ages cannot be read, as Home is", async () => {
    const service = new AdminNavCountsService(
      deps({
        getManualReviewCount: async () => 3,
        getQueueAges: async () => {
          throw new Error("slow");
        },
      }),
    );
    expect((await service.getCounts()).tones?.manual_review).toBe("neutral");
  });

  it("leaves a failed counter out of the tones", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const service = new AdminNavCountsService(
      deps({
        getManualReviewCount: async () => {
          throw new Error("down");
        },
      }),
    );
    const counts = await service.getCounts();
    expect(counts.manualReviewCount).toBeNull();
    expect(counts.tones).not.toHaveProperty("manual_review");
  });
});
