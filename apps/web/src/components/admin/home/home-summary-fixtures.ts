import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import type { HomeLoaders } from "@/lib/admin/home/home-model";
import type { HomeSalesData } from "@/lib/admin/home/home-sales-data";
import type { AdminSaleReadinessRow } from "@/lib/data/http/admin-sale-readiness.schema";
import {
  FINANCE_ACCESS,
  SALEROOM_ACCESS,
  type UserStaffRole,
  userHasAccessTo,
} from "@auction/types";
import {
  HOME_QUEUE_COPY,
  HOME_QUEUE_RULES,
  type HomeQueueDto,
  type HomeQueueId,
  type HomeSummaryDto,
  type HomeTodayDto,
  type HomeTodayEventDto,
  homeQueueTone,
} from "@auction/validators";
import type { HomeKitRole } from "./home-kit-roles";
import { HOME_FIXTURE_NOW } from "./home-metrics-fixtures";

/**
 * Realistic, deterministic fixtures for the work sections of the Bid admin home: what each role's
 * reads would answer, in each state. The kit page, the tests and the screenshots all draw from
 * here, next to the charts' fixtures (`home-metrics-fixtures.ts`). Shapes follow the contracts in
 * `@auction/validators` and nothing else; the tones are computed from the registry's own rules, so
 * a fixture row is the colour the product would give it.
 */

const MINUTE = 60_000;
const DAY_MINUTES = 24 * 60;

const at = (now: Date, minutes: number) => new Date(now.getTime() + minutes * MINUTE).toISOString();

// ---------------------------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------------------------

type SaleOverrides = Partial<AdminSaleReadinessRow> &
  Pick<AdminSaleReadinessRow, "saleId" | "title">;

function sale(over: SaleOverrides): AdminSaleReadinessRow {
  return {
    status: "scheduled",
    deliveryMode: "online",
    runsOn: "lax",
    startTime: null,
    closesAt: null,
    department: null,
    coverUrl: null,
    live: null,
    daysToStart: null,
    lotsTotal: 0,
    lotsPublished: 0,
    lotsDraft: 0,
    lotsMissingPhotos: 0,
    lotsMissingEstimates: 0,
    lotsEstimateAboveCeiling: 0,
    pendingRegistrations: 0,
    pendingTelephoneBookings: 0,
    sessionStatus: null,
    blockers: [],
    href: `/admin/sales/${over.saleId}`,
    consoleHref: null,
    ...over,
  };
}

/** How the live sales read: closing its lots, waiting for its first lot, both, or many at once. */
export type HomeLiveShape = "closing" | "first-lot" | "both" | "many" | "none";

export type HomeSalesFixtureOptions = {
  now?: Date;
  live?: HomeLiveShape;
  /** Whether the viewer has finance access: hammer so far is absent, never 0, without it. */
  money?: boolean;
  /** Whether the viewer runs the room: the console link is for them only. */
  operator?: boolean;
};

function liveSales(
  shape: HomeLiveShape,
  now: Date,
  money: boolean,
  operator: boolean,
): AdminSaleReadinessRow[] {
  const closing = sale({
    saleId: "coins-dec",
    title: "Coins, Medals and Banknotes",
    status: "live",
    department: "coins-medals",
    startTime: at(now, -DAY_MINUTES),
    closesAt: at(now, 60),
    lotsTotal: 180,
    lotsPublished: 180,
    daysToStart: -1,
    live: {
      firstLotClosesAt: null,
      lot: { number: 17, of: 180 },
      sold: 16,
      bids: 1412,
      bidders: 324,
      ...(money ? { hammerPence: 21_300_000 } : {}),
    },
    ...(operator ? { consoleHref: "/admin/saleroom/coins-dec" } : {}),
  });
  const firstLot = (id: string, title: string, department: string, bids: number, bidders: number) =>
    sale({
      saleId: id,
      title,
      status: "live",
      department,
      startTime: at(now, -DAY_MINUTES),
      closesAt: at(now, 3 * 60 + 28),
      lotsTotal: 120,
      lotsPublished: 120,
      daysToStart: -1,
      live: { firstLotClosesAt: at(now, 3 * 60 + 28), lot: null, sold: null, bids, bidders },
      ...(operator ? { consoleHref: `/admin/saleroom/${id}` } : {}),
    });
  switch (shape) {
    case "none":
      return [];
    case "closing":
      return [closing];
    case "first-lot":
      return [firstLot("watches-dec", "Watches and Fine Jewellery", "watches-clocks", 412, 96)];
    case "both":
      return [
        closing,
        firstLot("watches-dec", "Watches and Fine Jewellery", "watches-clocks", 412, 96),
      ];
    case "many":
      return [
        closing,
        firstLot("watches-dec", "Watches and Fine Jewellery", "watches-clocks", 412, 96),
        firstLot("art-dec", "Modern and Contemporary Art", "paintings", 288, 71),
        firstLot("books-dec", "Rare Books and Manuscripts", "books-manuscripts", 64, 22),
        firstLot("motor-dec", "Classic Motor Cars", "motor-cars", 31, 12),
      ];
  }
}

/** The sales that are not live yet: soonest first, as the API orders them. */
function upcomingSales(now: Date, skip: ReadonlySet<string>): AdminSaleReadinessRow[] {
  const days = (n: number) => at(now, n * DAY_MINUTES - 272);
  return [
    sale({
      saleId: "watches-dec",
      title: "Watches and Fine Jewellery",
      department: "watches-clocks",
      startTime: days(5),
      daysToStart: 5,
      lotsTotal: 120,
      lotsPublished: 120,
    }),
    sale({
      saleId: "art-jan",
      title: "Modern and Contemporary Art",
      department: "paintings",
      startTime: days(3),
      daysToStart: 3,
      lotsTotal: 120,
      lotsPublished: 96,
      lotsDraft: 12,
      lotsMissingPhotos: 12,
      blockers: [
        {
          id: "missing-photos",
          label: "12 missing photos",
          count: 12,
          href: "/admin/sales/art-jan/lots",
        },
        { id: "draft-lots", label: "12 draft lots", count: 12, href: "/admin/sales/art-jan/lots" },
      ],
    }),
    sale({
      saleId: "books-jan",
      title: "Rare Books and Manuscripts",
      department: "books-manuscripts",
      startTime: days(18),
      daysToStart: 18,
      lotsTotal: 60,
      lotsPublished: 60,
    }),
    sale({
      saleId: "motor-jan",
      title: "Motor Cars from the Collection of a Gentleman, Part Two",
      department: "motor-cars",
      runsOn: "atg",
      startTime: days(20),
      daysToStart: 20,
      lotsTotal: 40,
      lotsPublished: 40,
    }),
    sale({
      saleId: "jewel-feb",
      title: "Jewellery",
      department: "jewellery",
      startTime: days(34),
      daysToStart: 34,
      lotsTotal: 90,
      lotsPublished: 12,
    }),
    sale({
      saleId: "watches-feb",
      title: "Wristwatches",
      department: "watches-clocks",
      startTime: days(41),
      daysToStart: 41,
      lotsTotal: 150,
      lotsPublished: 20,
    }),
    sale({
      saleId: "art-feb",
      title: "Post-War and Contemporary Art",
      department: "paintings",
      startTime: days(48),
      daysToStart: 48,
      lotsTotal: 80,
      lotsPublished: 0,
      lotsDraft: 80,
      blockers: [
        { id: "draft-lots", label: "80 draft lots", count: 80, href: "/admin/sales/art-feb/lots" },
      ],
    }),
    sale({
      saleId: "prints-mar",
      title: "Fine Prints and Multiples",
      department: "fine-prints",
      startTime: days(62),
      daysToStart: 62,
      lotsTotal: 70,
      lotsPublished: 5,
    }),
  ].filter((row) => !skip.has(row.saleId));
}

/** Every live and coming-up sale, as one viewer would be sent them. */
export function homeSalesFixture(options: HomeSalesFixtureOptions = {}): AdminSaleReadinessRow[] {
  const { now = HOME_FIXTURE_NOW, live = "both", money = false, operator = false } = options;
  const running = liveSales(live, now, money, operator);
  return [...running, ...upcomingSales(now, new Set(running.map((row) => row.saleId)))];
}

/** What the API answers for a department: its rows up to the limit, and every department's count. */
export function homeSalesRead(
  all: readonly AdminSaleReadinessRow[],
  limit: number,
  department: string,
  /** More live sales than the fixture has rows for (the API counts all of them, rows or not). */
  liveCount?: number,
): HomeSalesData {
  const counts = new Map<string, number>();
  for (const row of all) {
    if (row.department) counts.set(row.department, (counts.get(row.department) ?? 0) + 1);
  }
  const rows = all.filter((row) => department === "all" || row.department === department);
  return {
    rows: rows.slice(0, limit),
    total: all.length,
    live: liveCount ?? all.filter((row) => row.live).length,
    departments: [...counts].map(([slug, count]) => ({ slug, count })),
  };
}

// ---------------------------------------------------------------------------------------------
// Queues
// ---------------------------------------------------------------------------------------------

type QueueSpec = {
  id: HomeQueueId;
  count: number;
  oldestAgeMinutes?: number;
  /** Items past a legal or agreed deadline. */
  pastDeadline?: number;
  /** Items past our own reply time, where the counter knows. */
  pastTarget?: number;
};

/** A queue as the API sends it: the registry's words, link and tone rule, nothing hardcoded. */
function queueOf(spec: QueueSpec): HomeQueueDto {
  const tone = homeQueueTone(HOME_QUEUE_RULES[spec.id], {
    count: spec.count,
    oldestAgeMinutes: spec.oldestAgeMinutes ?? null,
    pastDeadline: spec.pastDeadline ?? 0,
    ...(spec.pastTarget !== undefined ? { pastTarget: spec.pastTarget } : {}),
  });
  return {
    id: spec.id,
    ...HOME_QUEUE_COPY[spec.id],
    count: spec.count,
    tone,
    legal: spec.id === "data_requests" && (spec.pastDeadline ?? 0) > 0,
    ...(spec.oldestAgeMinutes !== undefined ? { oldestAgeMinutes: spec.oldestAgeMinutes } : {}),
  };
}

const FAILED_PAYOUTS: QueueSpec = {
  id: "failed_payouts",
  count: 2,
  oldestAgeMinutes: 2 * DAY_MINUTES,
};
const DATA_REQUESTS: QueueSpec = {
  id: "data_requests",
  count: 2,
  oldestAgeMinutes: 9 * DAY_MINUTES,
  pastDeadline: 1,
};
const MANUAL_REVIEW: QueueSpec = {
  id: "manual_review",
  count: 31,
  oldestAgeMinutes: 6 * DAY_MINUTES,
};
const SUBMISSIONS: QueueSpec = { id: "submissions", count: 6, oldestAgeMinutes: 4 * DAY_MINUTES };
const CONDITION_REPORTS: QueueSpec = {
  id: "condition_reports",
  count: 3,
  oldestAgeMinutes: 2 * DAY_MINUTES - 60,
};
const TELEPHONE: QueueSpec = {
  id: "telephone_bookings",
  count: 4,
  oldestAgeMinutes: 26 * 60,
};
const AML: QueueSpec = { id: "aml", count: 5, oldestAgeMinutes: 20 * 60 };
const FULFILMENT: QueueSpec = {
  id: "lot_fulfilment",
  count: 14,
  oldestAgeMinutes: 2 * DAY_MINUTES,
};
const INBOX: QueueSpec = { id: "inbox", count: 3, oldestAgeMinutes: 95 };
const COLLECTIONS: QueueSpec = { id: "collections", count: 4 };

const QUEUES: Readonly<Record<string, readonly QueueSpec[]>> = {
  administrator: [
    FAILED_PAYOUTS,
    DATA_REQUESTS,
    MANUAL_REVIEW,
    SUBMISSIONS,
    CONDITION_REPORTS,
    TELEPHONE,
    AML,
    FULFILMENT,
    INBOX,
    COLLECTIONS,
  ],
  "sales-manager": [
    TELEPHONE,
    SUBMISSIONS,
    CONDITION_REPORTS,
    { id: "withdrawals", count: 1, oldestAgeMinutes: 90 },
    INBOX,
  ],
  specialist: [
    SUBMISSIONS,
    CONDITION_REPORTS,
    { id: "withdrawals", count: 1, oldestAgeMinutes: 90 },
    { id: "artists", count: 2, oldestAgeMinutes: DAY_MINUTES },
  ],
  clerk: [TELEPHONE, { id: "onboarding_issues", count: 2, oldestAgeMinutes: 3 * DAY_MINUTES }],
  finance: [
    FAILED_PAYOUTS,
    { id: "disputes", count: 1, oldestAgeMinutes: 5 * DAY_MINUTES, pastDeadline: 1 },
    MANUAL_REVIEW,
  ],
  "client-services": [
    { id: "inbox", count: 5, oldestAgeMinutes: 3 * 60, pastTarget: 2 },
    { id: "enquiries", count: 7, oldestAgeMinutes: 26 * 60, pastTarget: 1 },
    { id: "onboarding_issues", count: 2, oldestAgeMinutes: 3 * DAY_MINUTES },
    { id: "purchase_problems", count: 1, oldestAgeMinutes: DAY_MINUTES },
  ],
  fulfilment: [
    FULFILMENT,
    COLLECTIONS,
    { id: "deliveries", count: 3, oldestAgeMinutes: 2 * DAY_MINUTES },
  ],
  compliance: [
    DATA_REQUESTS,
    AML,
    { id: "source_of_funds", count: 3, oldestAgeMinutes: 2 * DAY_MINUTES },
    { id: "stripe_requirements", count: 1, oldestAgeMinutes: 4 * DAY_MINUTES },
  ],
  "read-only": [
    DATA_REQUESTS,
    FAILED_PAYOUTS,
    MANUAL_REVIEW,
    SUBMISSIONS,
    AML,
    FULFILMENT,
    INBOX,
    COLLECTIONS,
  ],
};

/** Roles that hold several staff roles read each one's queues, once. */
function queuesFor(role: HomeKitRole): QueueSpec[] {
  const own = QUEUES[role.id];
  if (own) return [...own];
  const merged = new Map<HomeQueueId, QueueSpec>();
  for (const staffRole of role.roles) {
    for (const spec of QUEUES[KEY_BY_ROLE[staffRole] ?? ""] ?? []) merged.set(spec.id, spec);
  }
  return [...merged.values()];
}

const KEY_BY_ROLE: Partial<Record<UserStaffRole, string>> = {
  administrator: "administrator",
  sales_manager: "sales-manager",
  specialist: "specialist",
  saleroom_clerk: "clerk",
  finance: "finance",
  client_services: "client-services",
  fulfilment: "fulfilment",
  compliance: "compliance",
  read_only: "read-only",
};

// ---------------------------------------------------------------------------------------------
// Assigned
// ---------------------------------------------------------------------------------------------

const ASSIGNED_HREF = "/admin/works?assignment=mine";

function assignedFor(role: HomeKitRole, now: Date): HomeSummaryDto["assigned"] {
  if (role.roles.length === 1 && role.roles[0] === "read_only") return null;
  const task = (
    id: string,
    title: string,
    subtitle: string | null,
    dueMinutes: number,
    overdue = false,
  ) => ({
    id,
    title,
    subtitle,
    href: `/admin/works?item=${id}`,
    dueAt: at(now, dueMinutes),
    overdue,
  });
  if (role.id === "clerk") {
    return {
      total: 2,
      overdue: 0,
      href: ASSIGNED_HREF,
      items: [
        task(
          "t1",
          "Confirm telephone lines for Coins and Medals",
          "Coins, Medals and Banknotes",
          2 * 60 + 28,
        ),
        task("t2", "Check absentee bids on lots 40 to 60", null, DAY_MINUTES),
      ],
    };
  }
  if (role.id === "finance") {
    return {
      total: 5,
      overdue: 0,
      href: ASSIGNED_HREF,
      items: [
        task("t6", "Retry the failed payout to Hartley & Co", "Payouts", 60),
        task("t7", "Reply to the dispute on invoice 20418", "Disputes", DAY_MINUTES),
        task("t8", "Review the five payments in manual review over 5 days", null, 3 * DAY_MINUTES),
      ],
    };
  }
  return {
    total: 8,
    overdue: 2,
    href: ASSIGNED_HREF,
    items: [
      task(
        "t3",
        "Write the catalogue note for lot 112",
        "Watches and Fine Jewellery",
        -2 * DAY_MINUTES,
        true,
      ),
      task("t9", "Send the condition report to M. Okafor", "Paintings", -(5 * 60 + 32), true),
      task("t4", "Review submission from M. Okafor", "Paintings", 2 * 60 + 28),
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------------------------

export type HomeSummaryFixtureOptions = {
  now?: Date;
  /** A counter that failed: its row stays with a dash, never a 0. */
  unavailableQueues?: readonly HomeQueueId[];
  /** Leave Assigned to you out, as when nothing is assigned. */
  noAssigned?: boolean;
  /** More queues than the seven the card draws. */
  manyQueues?: boolean;
};

export function homeSummaryFixture(
  role: HomeKitRole,
  options: HomeSummaryFixtureOptions = {},
): HomeSummaryDto {
  const { now = HOME_FIXTURE_NOW, noAssigned = false } = options;
  const queues = queuesFor(role).map(queueOf);
  const viewOnly = role.roles.length === 1 && role.roles[0] === "read_only";
  return {
    generatedAt: now.toISOString(),
    viewer: { viewOnly, department: null },
    queues,
    queueTotal: queues.reduce((sum, queue) => sum + queue.count, 0),
    assigned: noAssigned ? null : assignedFor(role, now),
    unavailable: [],
    unavailableQueues:
      options.unavailableQueues !== undefined
        ? [...options.unavailableQueues]
        : role.id === "finance"
          ? ["purchase_problems"]
          : [],
  };
}

/** A summary with nothing waiting: every queue clear and nothing assigned. */
export function homeEmptySummaryFixture(role: HomeKitRole, now = HOME_FIXTURE_NOW): HomeSummaryDto {
  return {
    ...homeSummaryFixture(role, { now, unavailableQueues: [] }),
    queues: [],
    queueTotal: 0,
    assigned: null,
  };
}

// ---------------------------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------------------------

const event = (
  id: string,
  now: Date,
  clock: string,
  title: string,
  over: Partial<HomeTodayEventDto> = {},
): HomeTodayEventDto => ({
  id,
  at: `${now.toISOString().slice(0, 10)}T${clock}:00Z`,
  title,
  kind: "other",
  type: "collections",
  ...over,
});

function todayEvents(now: Date): Record<string, HomeTodayEventDto> {
  return {
    collection: event("e1", now, "09:00", "Collections: Mayfair", { detail: "Watches" }),
    opened: event("e2", now, "10:30", "Coins, Medals and Banknotes opens", {
      kind: "sale",
      type: "sale_opens",
    }),
    dataRequest: event("e3", now, "15:00", "Data request due: J. Moore", {
      detail: "Subject access",
      kind: "legal",
      type: "data_request_due",
      href: "/admin/compliance/data-requests",
    }),
    closes: event("e4", now, "17:00", "Watches and Fine Jewellery closes", {
      detail: "First lot at 18:00",
      kind: "sale",
      live: true,
      type: "first_lot_closes",
      href: "/admin/sales/watches-dec",
    }),
    phones: event("e5", now, "17:30", "Telephone lines open", {
      detail: "Lines 1 to 6",
      type: "telephone_bidding",
    }),
    dispute: event("e6", now, "18:00", "Dispute reply due: invoice 20418", {
      kind: "legal",
      type: "dispute_due",
      href: "/admin/disputes",
    }),
    soho: event("e7", now, "19:00", "Collections: Soho"),
  };
}

const TODAY_KEYS: Readonly<Record<string, readonly string[]>> = {
  clerk: ["opened", "closes", "phones"],
  specialist: ["collection", "opened", "closes", "soho"],
  finance: ["opened", "closes", "dispute", "soho"],
  "read-only": ["collection", "opened", "dataRequest", "closes", "phones", "dispute", "soho"],
};
const TODAY_DEFAULT = ["collection", "opened", "closes", "soho"];

export type HomeTodayFixtureOptions = {
  now?: Date;
  /** More than five events, so the timeline ends in "N more today". */
  many?: boolean;
  /** Some kinds of event could not be read. */
  partial?: boolean;
};

export function homeTodayFixture(
  role: HomeKitRole,
  options: HomeTodayFixtureOptions = {},
): HomeTodayDto {
  const { now = HOME_FIXTURE_NOW, many = false, partial = false } = options;
  const all = todayEvents(now);
  const keys = many ? Object.keys(all) : (TODAY_KEYS[role.id] ?? TODAY_DEFAULT);
  const events = keys.map((key) => all[key] as HomeTodayEventDto);
  return {
    generatedAt: now.toISOString(),
    timeZone: "Europe/London",
    date: now.toISOString().slice(0, 10),
    events,
    total: events.length,
    unavailable: partial ? ["collections"] : [],
  };
}

// ---------------------------------------------------------------------------------------------
// Loaders
// ---------------------------------------------------------------------------------------------

/** How a block's read answers: with data, with nothing in it, or not at all. */
export type HomeWorkMode = "ready" | "empty" | "failed" | "forbidden";

export type HomeWorkScenario = {
  live?: HomeLiveShape;
  summary?: HomeSummaryFixtureOptions;
  today?: HomeTodayFixtureOptions;
  /** How many sales are live in all, when more than the rows the fixture has. */
  liveCount?: number;
};

/** The default live shape of a role: the clerk sees one sale closing, finance the same with money. */
function defaultLive(role: HomeKitRole): HomeLiveShape {
  if (role.id === "clerk" || role.id === "finance" || role.id === "sales-manager-finance") {
    return "closing";
  }
  if (role.id === "administrator" || role.id === "sales-manager") return "both";
  return "first-lot";
}

/**
 * The reads a role's Home would make in each state. The sales read filters by department and
 * counts every department's sales the way the API does; money and the console are only in the rows
 * of a viewer who has them, as the API leaves them out for everyone else.
 */
export function homeWorkLoaders(
  role: HomeKitRole,
  mode: HomeWorkMode,
  scenario: HomeWorkScenario = {},
  now: Date = HOME_FIXTURE_NOW,
): HomeLoaders {
  const money = userHasAccessTo("staff", [...role.roles], FINANCE_ACCESS);
  const operator = userHasAccessTo("staff", [...role.roles], SALEROOM_ACCESS);
  const unavailable = async () => HOME_UNAVAILABLE;
  if (mode === "failed") {
    return {
      metrics: unavailable,
      summary: unavailable,
      today: unavailable,
      sales: unavailable,
      liveCount: unavailable,
    };
  }
  if (mode === "forbidden") {
    const forbidden = async () => HOME_FORBIDDEN;
    return {
      metrics: forbidden,
      summary: forbidden,
      today: forbidden,
      sales: forbidden,
      liveCount: forbidden,
    };
  }
  const empty = mode === "empty";
  const live = empty ? "none" : (scenario.live ?? defaultLive(role));
  const sales = empty ? [] : homeSalesFixture({ now, live, money, operator });
  const running = sales.filter((row) => row.live).length;
  return {
    metrics: unavailable,
    summary: async () =>
      homeReady(
        empty
          ? homeEmptySummaryFixture(role, now)
          : homeSummaryFixture(role, {
              now,
              ...scenario.summary,
            }),
      ),
    today: async () =>
      homeReady(
        empty
          ? { ...homeTodayFixture(role, { now }), events: [], total: 0 }
          : homeTodayFixture(role, { now, ...scenario.today }),
      ),
    sales: async (limit, department) =>
      homeReady(homeSalesRead(sales, limit, department, scenario.liveCount)),
    liveCount: async () => homeReady(scenario.liveCount ?? running),
  };
}
