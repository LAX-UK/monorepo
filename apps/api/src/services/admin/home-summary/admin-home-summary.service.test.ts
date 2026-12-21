import type { HomeQueueAges } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { AdminNavCounts } from "../admin-nav-counts.service.js";
import {
  AdminHomeSummaryService,
  HOME_ASSIGNED_HREF,
  buildHomeQueue,
  isViewOnly,
} from "./admin-home-summary.service.js";
import type { IHomeQueueCounters } from "./home-queue-counters.js";
import { HOME_QUEUES } from "./home-queues.js";

/** Monday 21 December 2026, 09:30 in London (GMT). */
const NOW = new Date("2026-12-21T09:30:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

const zeroNav = (patch: Partial<AdminNavCounts> = {}): AdminNavCounts => ({
  submissionsPending: 0,
  artistsPending: 0,
  conditionReportsPending: 0,
  manualReviewCount: 0,
  onboardingIssuesTotal: 0,
  lotFulfilmentPending: 0,
  collectionsToHandOver: 0,
  withdrawalsPending: 0,
  disputesOpen: 0,
  payoutsFailed: 0,
  saleroomLiveCount: 0,
  invitationsPending: 0,
  draftSalesNeedingSetup: 0,
  draftLotsMissingPhotos: 0,
  amlScreeningsPending: 0,
  sourceOfFundsPending: 0,
  telephoneBookingsPending: 0,
  legalEntityStripeRequirementsCount: 0,
  failedJobsNeedsReview: 0,
  ...patch,
});

function build(
  options: {
    nav?: Partial<AdminNavCounts>;
    counters?: Partial<IHomeQueueCounters>;
    ages?: HomeQueueAges | Error;
    assigned?: unknown;
    department?: string | null;
  } = {},
) {
  const navCounts = vi.fn(async () => zeroNav(options.nav));
  const counters: IHomeQueueCounters = {
    navCounts,
    dataRequests: async () => ({ dueSoon: 0, overdue: 0 }),
    deliveriesWaiting: async () => 0,
    purchaseProblemsOpen: async () => 0,
    ...options.counters,
  };
  const readQueueAges = vi.fn(async () => {
    if (options.ages instanceof Error) throw options.ages;
    return options.ages ?? {};
  });
  const listWorkItems = vi.fn(async () => {
    if (options.assigned instanceof Error) throw options.assigned;
    return (
      options.assigned ?? {
        items: [],
        nextCursor: null,
        counts: { total: 0, urgent: 0, byDomain: {} },
      }
    );
  });
  const service = new AdminHomeSummaryService({
    counters,
    ages: { readQueueAges },
    workItems: { listWorkItems: listWorkItems as never },
    departments: { getDepartment: async () => options.department ?? null },
    now: () => NOW,
  });
  return { service, navCounts, readQueueAges, listWorkItems };
}

const admin = { userId: "u1", role: "staff" as const, staffRoles: ["administrator"] as never };

describe("the same counters as the menu badges", () => {
  it("reads the shared nav counts service once and uses its numbers as they are", async () => {
    const { service, navCounts } = build({
      nav: { manualReviewCount: 31, payoutsFailed: 2, saleroomLiveCount: 1 },
    });
    const summary = await service.getSummary(admin);
    expect(navCounts).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(summary.queues.map((q) => [q.id, q.count]))).toEqual({
      failed_payouts: 2,
      manual_review: 31,
    });
    expect(summary.queueTotal).toBe(33);
    expect(summary.liveSales).toBe(1);
  });

  it("has one queue for every menu badge that counts work, each reading a nav counter once", () => {
    const keys = HOME_QUEUES.flatMap((q) => (q.source.from === "nav" ? [q.source.key] : []));
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(HOME_QUEUES.map((q) => q.id)).size).toBe(HOME_QUEUES.length);
    for (const key of [
      "manualReviewCount",
      "disputesOpen",
      "payoutsFailed",
      "amlScreeningsPending",
      "sourceOfFundsPending",
      "submissionsPending",
      "conditionReportsPending",
      "telephoneBookingsPending",
      "lotFulfilmentPending",
      "collectionsToHandOver",
      "onboardingIssuesTotal",
      "failedJobsNeedsReview",
    ] as const) {
      expect(keys).toContain(key);
    }
  });

  it("counts data requests as the menu does: overdue and due within seven days together", async () => {
    const { service } = build({
      counters: { dataRequests: async () => ({ dueSoon: 3, overdue: 1 }) },
    });
    const summary = await service.getSummary({ ...admin, staffRoles: ["compliance"] as never });
    expect(summary.queues.find((q) => q.id === "data_requests")).toMatchObject({
      count: 4,
      tone: "danger",
      legal: true,
    });
  });

  it("leaves a queue out, rather than showing 0, when its own counter cannot be read", async () => {
    const { service } = build({
      nav: { manualReviewCount: 2 },
      counters: {
        deliveriesWaiting: async () => {
          throw new Error("down");
        },
        purchaseProblemsOpen: async () => 5,
      },
    });
    const summary = await service.getSummary(admin);
    expect(summary.queues.map((q) => q.id)).toContain("purchase_problems");
    expect(summary.queues.map((q) => q.id)).not.toContain("deliveries");
    expect(summary.unavailable).toEqual([]);
  });
});

describe("tone, ordering and ages", () => {
  it("earns red only from a passed deadline, amber past our target, and nothing else", async () => {
    const { service } = build({
      nav: {
        payoutsFailed: 1,
        disputesOpen: 6,
        manualReviewCount: 31,
        submissionsPending: 12,
        lotFulfilmentPending: 90,
      },
      ages: {
        failed_payouts: { oldestAt: minutesAgo(60), dueAt: null, pastDeadline: 0 },
        disputes: { oldestAt: minutesAgo(5000), dueAt: minutesAgo(30), pastDeadline: 1 },
        manual_review: { oldestAt: minutesAgo(6 * 24 * 60), dueAt: null, pastDeadline: 0 },
        submissions: { oldestAt: minutesAgo(60), dueAt: null, pastDeadline: 0 },
      },
    });
    const { queues } = await service.getSummary(admin);
    const tones = Object.fromEntries(queues.map((q) => [q.id, q.tone]));
    expect(tones).toEqual({
      failed_payouts: "danger",
      disputes: "danger",
      manual_review: "warning",
      submissions: "neutral",
      lot_fulfilment: "neutral",
    });
    // Most urgent first: red (the older wait first), then amber, then neutral (a known wait before none).
    expect(queues.map((q) => q.id)).toEqual([
      "disputes",
      "failed_payouts",
      "manual_review",
      "submissions",
      "lot_fulfilment",
    ]);
  });

  it("gives the oldest item as a time and as whole minutes, and the next due time", async () => {
    const { service } = build({
      nav: { disputesOpen: 2 },
      ages: {
        disputes: {
          oldestAt: minutesAgo(125.9),
          dueAt: new Date("2026-12-22T10:00:00Z"),
          pastDeadline: 0,
        },
      },
    });
    const [q] = (await service.getSummary(admin)).queues;
    expect(q).toMatchObject({
      oldestAt: minutesAgo(125.9).toISOString(),
      oldestAgeMinutes: 125,
      dueAt: "2026-12-22T10:00:00.000Z",
      tone: "neutral",
    });
  });

  it("leaves age and due time out where the source records none", () => {
    const def = HOME_QUEUES.find((d) => d.id === "lot_fulfilment");
    if (!def) throw new Error("missing queue");
    const q = buildHomeQueue(def, { count: 4, overdue: 0 }, {}, NOW);
    expect(q).not.toHaveProperty("oldestAt");
    expect(q).not.toHaveProperty("oldestAgeMinutes");
    expect(q).not.toHaveProperty("dueAt");
  });

  it("falls back to neutral rows, with the counts still true, when ages cannot be read", async () => {
    const { service } = build({ nav: { manualReviewCount: 31 }, ages: new Error("slow") });
    const summary = await service.getSummary(admin);
    expect(summary.queues).toMatchObject([{ id: "manual_review", count: 31, tone: "neutral" }]);
    expect(summary.unavailable).toEqual([]);
  });

  it("does not read ages for someone who sees none of the queues that have them", async () => {
    const { service, readQueueAges } = build({ nav: { lotFulfilmentPending: 3 } });
    await service.getSummary({ ...admin, staffRoles: ["fulfilment"] as never });
    expect(readQueueAges).not.toHaveBeenCalled();
  });
});

describe("who sees which queue", () => {
  const nav = {
    manualReviewCount: 3,
    payoutsFailed: 1,
    amlScreeningsPending: 4,
    lotFulfilmentPending: 5,
    telephoneBookingsPending: 6,
  };
  const idsFor = async (staffRoles: string[]) => {
    const { service } = build({ nav });
    return (await service.getSummary({ ...admin, staffRoles: staffRoles as never })).queues
      .map((q) => q.id)
      .sort();
  };

  it("shows each role the queues of its own pages", async () => {
    expect(await idsFor(["finance"])).toEqual(["failed_payouts", "manual_review"]);
    expect(await idsFor(["compliance"])).toEqual(["aml"]);
    expect(await idsFor(["fulfilment"])).toEqual(["lot_fulfilment"]);
    expect(await idsFor(["saleroom_clerk"])).toContain("telephone_bookings");
    expect(await idsFor(["saleroom_clerk"])).not.toContain("manual_review");
  });

  it("gives two roles the union of their queues", async () => {
    expect(await idsFor(["finance", "compliance"])).toEqual([
      "aml",
      "failed_payouts",
      "manual_review",
    ]);
  });

  it("shows nothing to someone with no staff access, and still answers", async () => {
    expect(await idsFor([])).toEqual([]);
  });
});

describe("assigned to you", () => {
  const item = (id: string, dueAt: string | null) => ({
    id,
    title: `Task ${id}`,
    subtitle: null,
    href: `/admin/x/${id}`,
    dueAt,
  });
  const page = (items: ReturnType<typeof item>[], total = items.length) => ({
    items,
    nextCursor: null,
    counts: { total, urgent: 0, byDomain: {} },
  });

  it("lists the top three by due time, undated last, with the overdue ones marked", async () => {
    const { service, listWorkItems } = build({
      assigned: page(
        [
          item("late", "2026-12-23T10:00:00Z"),
          item("none", null),
          item("over", "2026-12-19T10:00:00Z"),
          item("today", "2026-12-21T17:00:00Z"),
        ],
        8,
      ),
    });
    const { assigned } = await service.getSummary(admin);
    expect(listWorkItems).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "u1",
        query: expect.objectContaining({ assignment: "mine" }),
      }),
    );
    expect(assigned).toMatchObject({ total: 8, overdue: 1, href: HOME_ASSIGNED_HREF });
    expect(assigned?.items.map((i) => [i.id, i.overdue])).toEqual([
      ["over", true],
      ["today", false],
      ["late", false],
    ]);
  });

  it("is null when nothing is assigned, so Needs you takes the full width", async () => {
    expect((await build().service.getSummary(admin)).assigned).toBeNull();
  });

  it("is null, and never asked for, for read-only staff", async () => {
    const { service, listWorkItems } = build({
      assigned: page([item("a", null)]),
      department: "watches-clocks",
    });
    const summary = await service.getSummary({ ...admin, staffRoles: ["read_only"] as never });
    expect(listWorkItems).not.toHaveBeenCalled();
    expect(summary.assigned).toBeNull();
    expect(summary.viewer).toEqual({ viewOnly: true, department: "watches-clocks" });
  });

  it("fails on its own: queues still come back, and the section is named", async () => {
    const { service } = build({ nav: { manualReviewCount: 2 }, assigned: new Error("down") });
    const summary = await service.getSummary(admin);
    expect(summary.assigned).toBeNull();
    expect(summary.unavailable).toEqual(["assigned"]);
    expect(summary.queues).toHaveLength(1);
  });

  it("names the queues when the shared counters fail, and still returns the assigned work", async () => {
    const { service } = build({
      counters: {
        navCounts: async () => {
          throw new Error("down");
        },
      },
      assigned: page([item("a", null)]),
    });
    const summary = await service.getSummary(admin);
    expect(summary.unavailable).toEqual(["queues"]);
    expect(summary.queues).toEqual([]);
    expect(summary.assigned?.total).toBe(1);
  });
});

describe("view only", () => {
  it("is only for people whose every role is read-only", () => {
    expect(isViewOnly(["read_only"] as never)).toBe(true);
    expect(isViewOnly(["read_only", "finance"] as never)).toBe(false);
    expect(isViewOnly([] as never)).toBe(false);
  });

  it("shows read-only staff everyone's queues, without money-gated detail leaking into the shape", async () => {
    const { service } = build({ nav: { manualReviewCount: 3, lotFulfilmentPending: 2 } });
    const summary = await service.getSummary({ ...admin, staffRoles: ["read_only"] as never });
    expect(summary.viewer.viewOnly).toBe(true);
    expect(JSON.stringify(summary)).not.toMatch(/Pence/);
  });
});
