import {
  type AdminNavCounts,
  EMPTY_ADMIN_NAV_COUNTS,
  readNavCounts,
} from "@/lib/data/http/admin-nav-counts.types";
import {
  HOME_QUEUE_IDS,
  HOME_QUEUE_RULES,
  type HomeQueueId,
  type HomeQueueTone,
  homeQueueTone,
} from "@auction/validators";
import { describe, expect, it } from "vitest";
import { getStaffNavGroups } from "./staff-nav";

const menu = (counts: Partial<AdminNavCounts>, pendingSubmissions = 0, pendingArtists = 0) =>
  getStaffNavGroups("staff", pendingSubmissions, ["administrator"], pendingArtists, {
    ...EMPTY_ADMIN_NAV_COUNTS,
    ...counts,
  }).flatMap((group) => group.items);

const item = (id: string, counts: Partial<AdminNavCounts>) =>
  menu(counts).find((entry) => entry.id === id);

/** The menu item that carries each Home queue's badge. */
const MENU_ITEM: Record<HomeQueueId, string> = {
  failed_payouts: "payouts",
  data_requests: "compliance-data-requests",
  disputes: "disputes",
  manual_review: "payments",
  aml: "compliance-aml",
  source_of_funds: "compliance-sof",
  submissions: "submissions",
  condition_reports: "condition-reports",
  telephone_bookings: "saleroom",
  lot_fulfilment: "lot-fulfilment",
  deliveries: "deliveries",
  collections: "collections",
  withdrawals: "lots",
  onboarding_issues: "onboarding-issues",
  purchase_problems: "purchase-problems",
  stripe_requirements: "legal-entities",
  failed_jobs: "failed-jobs",
  artists: "artists",
  inbox: "inbox",
  enquiries: "enquiries",
  private_sales: "private-sales",
};

const TONE_OF_BADGE = { default: "neutral", warning: "warning", danger: "danger" } as const;

describe("the menu's tones are Home's tones (urgency is earned)", () => {
  it("names the menu item of every queue Home has", () => {
    expect(Object.keys(MENU_ITEM).sort()).toEqual([...HOME_QUEUE_IDS].sort());
  });

  it("draws AML neutral, however many are waiting: it has no deadline and no target", () => {
    expect(item("compliance-aml", { amlScreeningsPending: 40 })).toMatchObject({
      badge: 40,
      badgeTone: "default",
    });
  });

  it("draws manual review amber only when the API says the oldest is past 48 hours", () => {
    expect(item("payments", { manualReviewCount: 31 })?.badgeTone).toBe("default");
    expect(
      item("payments", { manualReviewCount: 31, tones: { manual_review: "warning" } }),
    ).toMatchObject({ badge: 31, badgeTone: "warning" });
  });

  it("draws disputes red only once a reply-by has passed, as the API tells it", () => {
    expect(item("disputes", { disputesOpen: 6 })?.badgeTone).toBe("default");
    expect(item("disputes", { disputesOpen: 6, tones: { disputes: "danger" } })?.badgeTone).toBe(
      "danger",
    );
  });

  it("draws failed payouts red: a failure that was already due", () => {
    expect(item("payouts", { payoutsFailed: 1 })?.badgeTone).toBe("danger");
  });

  it("draws per-person queues by the same rule: data requests red past their legal date", () => {
    expect(item("compliance-data-requests", { dataRequestsDueSoon: 2 })?.badgeTone).toBe("default");
    expect(item("compliance-data-requests", { dataRequestsOverdue: 1 })?.badgeTone).toBe("danger");
  });

  it("draws enquiries and the inbox amber once one is past its reply time", () => {
    expect(item("enquiries", { enquiriesWaiting: 3 })?.badgeTone).toBe("default");
    expect(item("enquiries", { enquiriesWaiting: 3, enquiriesLate: 1 })?.badgeTone).toBe("warning");
    expect(item("inbox", { inboxWaitingForYou: 4 })?.badgeTone).toBe("default");
    expect(item("inbox", { inboxWaitingForYou: 4, inboxOverdueForYou: 1 })?.badgeTone).toBe(
      "warning",
    );
  });

  it("draws private sales red when one may have been sold twice", () => {
    expect(item("private-sales", { privateSalesAttention: 2 })?.badgeTone).toBe("default");
    expect(
      item("private-sales", { privateSalesAttention: 2, privateSalesUrgent: 1 })?.badgeTone,
    ).toBe("danger");
  });

  it("agrees with the shared rule for every queue and every tone the API can tell it", () => {
    const COUNT_KEY: Partial<Record<HomeQueueId, keyof AdminNavCounts>> = {
      failed_payouts: "payoutsFailed",
      disputes: "disputesOpen",
      manual_review: "manualReviewCount",
      aml: "amlScreeningsPending",
      source_of_funds: "sourceOfFundsPending",
      condition_reports: "conditionReportsPending",
      telephone_bookings: "telephoneBookingsPending",
      lot_fulfilment: "lotFulfilmentPending",
      collections: "collectionsToHandOver",
      withdrawals: "withdrawalsPending",
      onboarding_issues: "onboardingIssuesTotal",
      stripe_requirements: "legalEntityStripeRequirementsCount",
      failed_jobs: "failedJobsNeedsReview",
    };
    const tones: HomeQueueTone[] = ["neutral", "warning", "danger"];
    for (const [id, key] of Object.entries(COUNT_KEY) as [HomeQueueId, keyof AdminNavCounts][]) {
      for (const tone of tones) {
        const entry = item(MENU_ITEM[id], { [key]: 3, tones: { [id]: tone } });
        expect(entry?.badge, id).toBe(3);
        // Whatever tone the API told the row, the badge is drawn in the same one.
        expect(TONE_OF_BADGE[entry?.badgeTone as keyof typeof TONE_OF_BADGE], `${id} ${tone}`).toBe(
          tone,
        );
      }
      // Without a told tone, the rule's own answer for an item with no age is used.
      const alone = item(MENU_ITEM[id], { [key]: 3 });
      expect(TONE_OF_BADGE[alone?.badgeTone as keyof typeof TONE_OF_BADGE], id).toBe(
        homeQueueTone(HOME_QUEUE_RULES[id], { count: 3, oldestAgeMinutes: null, pastDeadline: 0 }),
      );
    }
  });

  it("draws submissions and artists from the same rules", () => {
    const groups = menu({}, 4, 2);
    expect(groups.find((entry) => entry.id === "submissions")).toMatchObject({
      badge: 4,
      badgeTone: "default",
    });
    expect(groups.find((entry) => entry.id === "artists")).toMatchObject({
      badge: 2,
      badgeTone: "default",
    });
  });
});

describe("a counter that failed draws no badge (H24)", () => {
  it("reads null from the API as no count, never as a number", () => {
    const counts = readNavCounts({ disputesOpen: null, payoutsFailed: 2, manualReviewCount: 5 });
    expect(counts.disputesOpen).toBe(0);
    expect(counts.payoutsFailed).toBe(2);
    const entries = menu(counts);
    expect(entries.find((entry) => entry.id === "disputes")).not.toHaveProperty("badge");
    expect(entries.find((entry) => entry.id === "payouts")).toMatchObject({ badge: 2 });
    expect(entries.find((entry) => entry.id === "payments")).toMatchObject({ badge: 5 });
  });

  it("ignores values that are not counts, and falls back to nothing when the body is not an object", () => {
    expect(readNavCounts({ disputesOpen: "7", payoutsFailed: -1 }).disputesOpen).toBe(0);
    expect(readNavCounts({ payoutsFailed: -1 }).payoutsFailed).toBe(0);
    expect(readNavCounts(null)).toEqual(EMPTY_ADMIN_NAV_COUNTS);
    expect(readNavCounts("nope")).toEqual(EMPTY_ADMIN_NAV_COUNTS);
  });

  it("carries the tones the API sent", () => {
    expect(readNavCounts({ tones: { manual_review: "warning" } }).tones).toEqual({
      manual_review: "warning",
    });
    expect(readNavCounts({}).tones).toBeUndefined();
  });
});
