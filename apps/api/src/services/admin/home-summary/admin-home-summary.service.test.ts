import type { HomeQueueAges } from "@auction/persistence/interfaces";
import {
  ADMIN_NAV_BADGE_KEYS,
  HOME_NAV_BADGES,
  HOME_QUEUE_IDS,
  HOME_QUEUE_RULES,
} from "@auction/validators";
import { describe, expect, it, vi } from "vitest";
import {
  ADMIN_NAV_COUNT_KEYS,
  type AdminNavCountKey,
  type AdminNavCounts,
  AdminNavCountsService,
} from "../admin-nav-counts.service.js";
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
  ...(Object.fromEntries(ADMIN_NAV_COUNT_KEYS.map((key) => [key, 0])) as Record<
    AdminNavCountKey,
    number
  >),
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
    inbox: async () => ({ waiting: 0, overdue: 0 }),
    enquiries: async () => ({ waiting: 0, late: 0 }),
    privateSales: async () => ({ total: 0, urgent: 0 }),
    ...options.counters,
  };
  const readQueueAges = vi.fn(async () => {
    if (options.ages instanceof Error) throw options.ages;
    return options.ages ?? {};
  });
  const assignedTo = vi.fn(async () => {
    if (options.assigned instanceof Error) throw options.assigned;
    return options.assigned ?? { total: 0, overdue: 0, items: [] };
  });
  const service = new AdminHomeSummaryService({
    counters,
    ages: { readQueueAges },
    workItems: { assignedTo: assignedTo as never },
    departments: { getDepartment: async () => options.department ?? null },
    now: () => NOW,
  });
  return { service, navCounts, readQueueAges, assignedTo };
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

  it("has a queue, or a documented exclusion, for every badge key the menu draws", () => {
    const queueIds = new Set(HOME_QUEUES.map((q) => q.id));
    expect(queueIds.size).toBe(HOME_QUEUES.length);
    // The registry and the Home list say the same thing about which queues exist.
    expect([...queueIds].sort()).toEqual([...HOME_QUEUE_IDS].sort());
    expect(Object.keys(HOME_QUEUE_RULES).sort()).toEqual([...HOME_QUEUE_IDS].sort());
    expect(Object.keys(HOME_NAV_BADGES).sort()).toEqual([...ADMIN_NAV_BADGE_KEYS].sort());
    for (const key of ADMIN_NAV_BADGE_KEYS) {
      const entry = HOME_NAV_BADGES[key];
      if ("queue" in entry) {
        expect(queueIds.has(entry.queue), `${key} points at a queue Home does not have`).toBe(true);
      } else {
        expect(entry.excluded.length, `${key} is excluded without a reason`).toBeGreaterThan(10);
      }
    }
  });

  it("answers for every key the nav counts service returns, so a new counter cannot be forgotten", async () => {
    const deps = Object.fromEntries(
      [
        "getSubmissionsPending",
        "getArtistsPending",
        "getConditionReportsPending",
        "getManualReviewCount",
        "getOnboardingIssuesTotal",
        "getLotFulfilmentPending",
        "getCollectionsToHandOver",
        "getWithdrawalsPending",
        "getDisputesOpen",
        "getPayoutsFailed",
        "getSaleroomLiveCount",
        "getInvitationsPending",
        "getDraftSalesNeedingSetup",
        "getDraftLotsMissingPhotos",
        "getAmlScreeningsPending",
        "getSourceOfFundsPending",
        "getTelephoneBookingsPending",
        "getLegalEntityStripeRequirements",
        "getFailedJobsNeedsReview",
      ].map((name) => [name, async () => 1]),
    );
    const counts = await new AdminNavCountsService(deps as never).getCounts();
    const returned = Object.keys(counts).filter((key) => key !== "tones");
    expect(returned.sort()).toEqual([...ADMIN_NAV_COUNT_KEYS].sort());
    const queueIds = new Set(HOME_QUEUES.map((q) => q.id));
    for (const key of returned) {
      const entry = HOME_NAV_BADGES[key as keyof typeof HOME_NAV_BADGES];
      expect(entry, `${key} is not in the badge registry`).toBeDefined();
      if ("queue" in entry) expect(queueIds.has(entry.queue)).toBe(true);
    }
    // Every nav counter that Home reads as a queue is one of the keys the service returns.
    for (const def of HOME_QUEUES) {
      if (def.source.from === "nav") {
        expect(returned).toContain(def.source.key);
        expect(HOME_NAV_BADGES[def.source.key]).toEqual({ queue: def.id });
      }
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
    // The queue is named as unavailable rather than silently shown as nothing waiting.
    expect(summary.unavailableQueues).toEqual(["deliveries"]);
    // One failed counter is a dash on its row, not a reason to replace the whole block.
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

  it("uses the one shared count for the total and the overdue, and the rows it gives", async () => {
    const { service, assignedTo } = build({
      assigned: {
        total: 80,
        // Overdue over the whole set, though only three rows come back.
        overdue: 7,
        items: [
          item("over", "2026-12-19T10:00:00Z"),
          item("today", "2026-12-21T17:00:00Z"),
          item("late", "2026-12-23T10:00:00Z"),
        ],
      },
    });
    const { assigned } = await service.getSummary(admin);
    expect(assignedTo).toHaveBeenCalledWith(admin, 3);
    expect(assigned).toMatchObject({ total: 80, overdue: 7, href: HOME_ASSIGNED_HREF });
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
    const { service, assignedTo } = build({
      assigned: { total: 1, overdue: 0, items: [item("a", null)] },
      department: "watches-clocks",
    });
    const summary = await service.getSummary({ ...admin, staffRoles: ["read_only"] as never });
    expect(assignedTo).not.toHaveBeenCalled();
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
      assigned: { total: 1, overdue: 0, items: [item("a", null)] },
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

describe("the queues the menu draws that Home used to miss", () => {
  it("counts Inbox, Enquiries and Private sales as the menu does, in the menu's tones", async () => {
    const { service } = build({
      counters: {
        inbox: async () => ({ waiting: 4, overdue: 1 }),
        enquiries: async () => ({ waiting: 3, late: 0 }),
        privateSales: async () => ({ total: 2, urgent: 1 }),
      },
    });
    const { queues } = await service.getSummary(admin);
    const byId = Object.fromEntries(queues.map((q) => [q.id, q]));
    expect(byId.inbox).toMatchObject({ count: 4, tone: "warning", href: "/admin/inbox" });
    expect(byId.enquiries).toMatchObject({ count: 3, tone: "neutral" });
    expect(byId.private_sales).toMatchObject({ count: 2, tone: "danger" });
  });

  it("asks each per-person counter for the person asking", async () => {
    const inbox = vi.fn(async () => ({ waiting: 1, overdue: 0 }));
    const { service } = build({ counters: { inbox } });
    await service.getSummary(admin);
    expect(inbox).toHaveBeenCalledWith(admin);
  });

  it("gates each on the menu item's own capability", async () => {
    const counters = {
      inbox: async () => ({ waiting: 4, overdue: 0 }),
      enquiries: async () => ({ waiting: 3, late: 0 }),
      privateSales: async () => ({ total: 2, urgent: 0 }),
    };
    const idsFor = async (staffRoles: string[]) =>
      (
        await build({ counters }).service.getSummary({ ...admin, staffRoles: staffRoles as never })
      ).queues
        .map((q) => q.id)
        .filter((id) => ["inbox", "enquiries", "private_sales"].includes(id))
        .sort();
    expect(await idsFor(["saleroom_clerk"])).toEqual([]);
    expect(await idsFor(["cataloguer"])).toEqual(["inbox"]);
    expect(await idsFor(["finance"])).toEqual(["inbox", "private_sales"]);
    expect(await idsFor(["administrator"])).toEqual(["enquiries", "inbox", "private_sales"]);
  });

  it("does not read the per-person counters nobody here may see", async () => {
    const inbox = vi.fn(async () => ({ waiting: 1, overdue: 0 }));
    const enquiries = vi.fn(async () => ({ waiting: 1, late: 0 }));
    const privateSales = vi.fn(async () => ({ total: 1, urgent: 0 }));
    const { service } = build({ counters: { inbox, enquiries, privateSales } });
    await service.getSummary({ ...admin, staffRoles: ["saleroom_clerk"] as never });
    expect(inbox).not.toHaveBeenCalled();
    expect(enquiries).not.toHaveBeenCalled();
    expect(privateSales).not.toHaveBeenCalled();
  });
});

describe("a counter that fails is unavailable, never 0 (H24)", () => {
  it("names the queue whose own counter failed, and still counts the rest", async () => {
    const { service } = build({
      nav: { manualReviewCount: 5, payoutsFailed: null },
    });
    const summary = await service.getSummary(admin);
    expect(summary.queues.map((q) => q.id)).toEqual(["manual_review"]);
    expect(summary.unavailableQueues).toContain("failed_payouts");
    expect(summary.unavailableQueues).not.toContain("manual_review");
    expect(summary.unavailable).toEqual([]);
  });

  it("names a failed per-person counter the same way", async () => {
    const { service } = build({
      counters: {
        enquiries: async () => {
          throw new Error("down");
        },
      },
    });
    const summary = await service.getSummary(admin);
    expect(summary.unavailableQueues).toEqual(["enquiries"]);
    expect(summary.unavailable).toEqual([]);
  });

  it("replaces the block only when the whole queue section failed to load", async () => {
    const { service } = build({
      counters: {
        navCounts: async () => {
          throw new Error("down");
        },
      },
    });
    const summary = await service.getSummary(admin);
    expect(summary.unavailable).toContain("queues");
  });

  it("is quiet when every counter answered", async () => {
    const summary = await build().service.getSummary(admin);
    expect(summary.unavailableQueues).toEqual([]);
    expect(summary.unavailable).toEqual([]);
  });
});

describe("the row and the menu badge share one tone", () => {
  it("takes the tone the nav counts carried for a queue, so the two cannot differ", async () => {
    const { service } = build({
      nav: { manualReviewCount: 3, tones: { manual_review: "warning" } },
    });
    const { queues } = await service.getSummary(admin);
    expect(queues).toMatchObject([{ id: "manual_review", tone: "warning" }]);
  });
});
