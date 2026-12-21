import { describe, expect, it } from "vitest";
import {
  ADMIN_NAV_BADGE_KEYS,
  HOME_ASSIGNED_ROWS,
  HOME_NAV_BADGES,
  HOME_QUEUE_COPY,
  HOME_QUEUE_IDS,
  HOME_QUEUE_RULES,
  HOME_TODAY_MAX_EVENTS,
  type HomeQueueToneRule,
  compareHomeQueues,
  homeQueueSchema,
  homeQueueTone,
  homeSummarySchema,
  homeTodaySchema,
} from "./admin-home-summary.js";
import {
  adminHomeSalesQuerySchema,
  adminHomeSalesResponseSchema,
  adminSaleReadinessRowSchema,
} from "./admin-sale-readiness.js";

const input = (count: number, oldestAgeMinutes: number | null = null, pastDeadline = 0) => ({
  count,
  oldestAgeMinutes,
  pastDeadline,
});

describe("the tone rule: urgency is earned", () => {
  it("is neutral for an empty queue, whatever its rule", () => {
    const rules: HomeQueueToneRule[] = [
      { kind: "failed" },
      { kind: "deadline" },
      { kind: "target", targetMinutes: 60 },
      { kind: "neutral" },
    ];
    for (const rule of rules) expect(homeQueueTone(rule, input(0, 9999, 5))).toBe("neutral");
  });

  it("is red for a failure that was already due, while any remain", () => {
    expect(homeQueueTone({ kind: "failed" }, input(1))).toBe("danger");
  });

  it("is red for a deadline only once an item is past it", () => {
    expect(homeQueueTone({ kind: "deadline" }, input(4, 100, 0))).toBe("neutral");
    expect(homeQueueTone({ kind: "deadline" }, input(4, 100, 1))).toBe("danger");
  });

  it("is amber only when the oldest has waited longer than our own target", () => {
    const rule: HomeQueueToneRule = { kind: "target", targetMinutes: 48 * 60 };
    expect(homeQueueTone(rule, input(31, 48 * 60))).toBe("neutral");
    expect(homeQueueTone(rule, input(31, 48 * 60 + 1))).toBe("warning");
    expect(homeQueueTone(rule, input(31, null))).toBe("neutral");
  });

  it("never turns a target red, however long the wait", () => {
    expect(homeQueueTone({ kind: "target", targetMinutes: 1 }, input(9, 10_000_000))).toBe(
      "warning",
    );
  });

  it("is amber for a reply owed once the counter itself reports one late", () => {
    const rule: HomeQueueToneRule = { kind: "target", targetMinutes: null };
    expect(homeQueueTone(rule, { ...input(5), pastTarget: 0 })).toBe("neutral");
    expect(homeQueueTone(rule, { ...input(5, 100_000), pastTarget: 0 })).toBe("neutral");
    expect(homeQueueTone(rule, { ...input(5), pastTarget: 2 })).toBe("warning");
  });

  it("is neutral where there is no deadline and no target", () => {
    expect(homeQueueTone({ kind: "neutral" }, input(50, 100_000, 7))).toBe("neutral");
  });
});

describe("ordering the queues", () => {
  const q = (tone: "danger" | "warning" | "neutral", count: number, age?: number) => ({
    tone,
    count,
    oldestAgeMinutes: age,
  });

  it("puts red before amber before neutral", () => {
    const sorted = [q("neutral", 99), q("danger", 1), q("warning", 5)].sort(compareHomeQueues);
    expect(sorted.map((x) => x.tone)).toEqual(["danger", "warning", "neutral"]);
  });

  it("orders a tone by the oldest wait, then by size", () => {
    const sorted = [q("warning", 9, 100), q("warning", 2, 500), q("warning", 7, 100)].sort(
      compareHomeQueues,
    );
    expect(sorted.map((x) => [x.count, x.oldestAgeMinutes])).toEqual([
      [2, 500],
      [9, 100],
      [7, 100],
    ]);
  });

  it("puts a queue with no known age after one with an age", () => {
    const sorted = [q("neutral", 50), q("neutral", 1, 5)].sort(compareHomeQueues);
    expect(sorted[0]?.count).toBe(1);
  });
});

describe("summary contract", () => {
  const queue = {
    id: "manual_review",
    label: "payments waiting for manual review",
    count: 31,
    href: "/admin/payments?manualReview=1",
    oldestAt: "2026-12-15T09:00:00.000Z",
    oldestAgeMinutes: 8640,
    tone: "warning",
    legal: false,
  };

  it("accepts a queue shaped for the kit's attention row", () => {
    expect(homeQueueSchema.parse(queue)).toEqual(queue);
    expect(homeQueueSchema.safeParse({ ...queue, count: 0 }).success).toBe(false);
    expect(homeQueueSchema.safeParse({ ...queue, tone: "red" }).success).toBe(false);
  });

  it("accepts a whole summary, with and without assigned work", () => {
    const base = {
      generatedAt: "2026-12-21T09:00:00.000Z",
      viewer: { viewOnly: false, department: null },
      queues: [queue],
      queueTotal: 31,
      liveSales: 1,
      unavailable: [],
    };
    expect(homeSummarySchema.safeParse({ ...base, assigned: null }).success).toBe(true);
    const assigned = {
      total: 8,
      overdue: 1,
      href: "/admin/works?assignment=mine",
      items: [
        { id: "a", title: "Review", subtitle: null, href: "/x", dueAt: null, overdue: false },
      ],
    };
    expect(homeSummarySchema.safeParse({ ...base, assigned }).success).toBe(true);
    expect(
      homeSummarySchema.safeParse({
        ...base,
        assigned: { ...assigned, items: Array(HOME_ASSIGNED_ROWS + 1).fill(assigned.items[0]) },
      }).success,
    ).toBe(false);
    expect(
      homeSummarySchema.safeParse({ ...base, assigned: null, unavailable: ["x"] }).success,
    ).toBe(false);
    expect(
      homeSummarySchema.safeParse({ ...base, assigned: null, unavailableQueues: ["deliveries"] })
        .success,
    ).toBe(true);
    expect(
      homeSummarySchema.safeParse({ ...base, assigned: null, unavailableQueues: ["not_a_queue"] })
        .success,
    ).toBe(false);
  });
});

describe("today contract", () => {
  const event = {
    id: "sale-opens:1",
    at: "2026-12-21T10:00:00.000Z",
    title: "Watches opens",
    kind: "sale",
    live: true,
    type: "sale_opens",
  };
  const today = {
    generatedAt: "2026-12-21T09:00:00.000Z",
    timeZone: "Europe/London",
    date: "2026-12-21",
    events: [event],
    total: 1,
  };

  it("accepts events in the timeline's own shape", () => {
    expect(homeTodaySchema.safeParse(today).success).toBe(true);
    expect(homeTodaySchema.safeParse({ ...today, date: "21 Dec" }).success).toBe(false);
    expect(homeTodaySchema.parse(today).unavailable).toEqual([]);
    expect(
      homeTodaySchema.safeParse({ ...today, unavailable: ["sales", "data_requests"] }).success,
    ).toBe(true);
    expect(homeTodaySchema.safeParse({ ...today, unavailable: ["weather"] }).success).toBe(false);
    expect(homeTodaySchema.safeParse({ ...today, timeZone: "UTC" }).success).toBe(false);
    expect(
      homeTodaySchema.safeParse({ ...today, events: [{ ...event, kind: "urgent" }] }).success,
    ).toBe(false);
  });

  it("caps the list but not the total", () => {
    const many = Array.from({ length: HOME_TODAY_MAX_EVENTS + 1 }, (_, i) => ({
      ...event,
      id: `e${i}`,
    }));
    expect(homeTodaySchema.safeParse({ ...today, events: many }).success).toBe(false);
    expect(
      homeTodaySchema.safeParse({ ...today, events: many.slice(0, 50), total: 80 }).success,
    ).toBe(true);
  });
});

describe("sale readiness rows", () => {
  const row = {
    saleId: "s1",
    title: "Sale",
    status: "active",
    deliveryMode: "online",
    startTime: null,
    daysToStart: null,
    lotsTotal: 3,
    lotsPublished: 3,
    lotsDraft: 0,
    lotsMissingPhotos: 0,
    lotsMissingEstimates: 0,
    pendingRegistrations: 0,
    pendingTelephoneBookings: 0,
    sessionStatus: null,
    blockers: [],
    href: "/admin/sales/s1",
    consoleHref: null,
  };

  it("still parses a row written before department, cover, closing time and progress existed", () => {
    expect(adminSaleReadinessRowSchema.parse(row)).toMatchObject({
      closesAt: null,
      department: null,
      coverUrl: null,
      live: null,
    });
  });

  it("carries live progress, with hammer only when present", () => {
    const live = {
      firstLotClosesAt: null,
      lot: { number: 17, of: 180 },
      sold: 16,
      bids: 1412,
      bidders: 324,
    };
    const parsed = adminSaleReadinessRowSchema.parse({ ...row, live });
    expect(parsed.live).toEqual(live);
    expect(parsed.live).not.toHaveProperty("hammerPence");
    expect(
      adminSaleReadinessRowSchema.parse({ ...row, live: { ...live, hammerPence: 21_300_000 } }).live
        ?.hammerPence,
    ).toBe(21_300_000);
  });
});

describe("home sales contract", () => {
  it("defaults to every department and six rows, and takes one department", () => {
    expect(adminHomeSalesQuerySchema.parse({})).toEqual({ limit: 6, dept: "all" });
    expect(adminHomeSalesQuerySchema.parse({ limit: "5", dept: "paintings" })).toEqual({
      limit: 5,
      dept: "paintings",
    });
  });

  it("refuses a department that does not exist", () => {
    expect(adminHomeSalesQuerySchema.safeParse({ dept: "nonsense" }).success).toBe(false);
  });

  it("carries the total and each department's count beside the rows", () => {
    const parsed = adminHomeSalesResponseSchema.parse({
      items: [],
      total: 9,
      live: 3,
      departments: [{ slug: "paintings", count: 4 }],
    });
    expect(parsed.total).toBe(9);
    expect(parsed.live).toBe(3);
    expect(adminHomeSalesResponseSchema.safeParse({ items: [] }).success).toBe(false);
  });
});

describe("the registry the menu and Home share", () => {
  it("has a tone rule for every queue, and no other", () => {
    expect(Object.keys(HOME_QUEUE_RULES).sort()).toEqual([...HOME_QUEUE_IDS].sort());
  });

  it("words and links every queue, and no other", () => {
    expect(Object.keys(HOME_QUEUE_COPY).sort()).toEqual([...HOME_QUEUE_IDS].sort());
    for (const id of HOME_QUEUE_IDS) {
      expect(HOME_QUEUE_COPY[id].label, id).not.toBe("");
      expect(HOME_QUEUE_COPY[id].href, id).toMatch(/^\/admin\//);
    }
  });

  it("answers for every badge key: a queue that exists, or a reason it is not one", () => {
    expect(Object.keys(HOME_NAV_BADGES).sort()).toEqual([...ADMIN_NAV_BADGE_KEYS].sort());
    for (const key of ADMIN_NAV_BADGE_KEYS) {
      const entry = HOME_NAV_BADGES[key];
      if ("queue" in entry) expect(HOME_QUEUE_IDS).toContain(entry.queue);
      else expect(entry.excluded).not.toBe("");
    }
  });

  it("gives every queue at least one badge key, so none is unreachable from the menu", () => {
    const covered = new Set(
      Object.values(HOME_NAV_BADGES).flatMap((entry) => ("queue" in entry ? [entry.queue] : [])),
    );
    expect([...covered].sort()).toEqual([...HOME_QUEUE_IDS].sort());
  });

  it("keeps the earned tones the menu now shares: AML neutral, manual review amber, disputes red only past reply-by", () => {
    const tone = (id: keyof typeof HOME_QUEUE_RULES, ageMin: number | null, past: number) =>
      homeQueueTone(HOME_QUEUE_RULES[id], input(3, ageMin, past));
    expect(tone("aml", 100_000, 0)).toBe("neutral");
    expect(tone("manual_review", 49 * 60, 0)).toBe("warning");
    expect(tone("manual_review", 10 * 60, 0)).toBe("neutral");
    expect(tone("disputes", 100_000, 0)).toBe("neutral");
    expect(tone("disputes", 100, 1)).toBe("danger");
    expect(tone("failed_payouts", null, 0)).toBe("danger");
    expect(tone("data_requests", null, 0)).toBe("neutral");
    expect(tone("data_requests", null, 1)).toBe("danger");
  });
});
