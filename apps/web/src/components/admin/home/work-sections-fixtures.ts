import { HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import type { HomeLoaders } from "@/lib/admin/home/home-model";
import type { AdminSaleReadinessRow } from "@/lib/data/http/admin-sale-readiness.schema";
import type { UserStaffRole } from "@auction/types";
import type {
  HomeQueueDto,
  HomeSummaryDto,
  HomeTodayDto,
  HomeTodayEventDto,
} from "@auction/validators";

/**
 * Realistic fixtures for the work sections of the Bid admin home: the clock, the four viewers the
 * design names, and what each one's reads would answer in each state. Test data only; no page
 * imports it.
 */

/** The clock every fixture is written against: Monday 21 December 2026, 14:32 GMT. */
export const WORK_SECTIONS_NOW = new Date("2026-12-21T14:32:00Z");

export const WORK_SECTION_VIEWER_IDS = ["clerk", "specialist", "finance", "readOnly"] as const;
export type WorkSectionViewerId = (typeof WORK_SECTION_VIEWER_IDS)[number];

export const WORK_SECTION_VIEWERS: Readonly<
  Record<WorkSectionViewerId, { label: string; roles: readonly UserStaffRole[] }>
> = {
  clerk: { label: "Saleroom clerk, during a live sale", roles: ["saleroom_clerk"] },
  specialist: { label: "Specialist", roles: ["specialist"] },
  finance: { label: "Finance", roles: ["finance"] },
  readOnly: { label: "Read-only", roles: ["read_only"] },
};

export const WORK_SECTION_STATES = ["ready", "empty", "loading", "failed"] as const;
export type WorkSectionState = (typeof WORK_SECTION_STATES)[number];

// ---------------------------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------------------------

const at = (minutes: number, seconds = 0) =>
  new Date(WORK_SECTIONS_NOW.getTime() + (minutes * 60 + seconds) * 1000).toISOString();

const DAY = 24 * 60;

function sale(
  over: Partial<AdminSaleReadinessRow> & Pick<AdminSaleReadinessRow, "saleId" | "title">,
) {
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
    pendingRegistrations: 0,
    pendingTelephoneBookings: 0,
    sessionStatus: null,
    blockers: [],
    href: `/admin/sales/${over.saleId}`,
    consoleHref: null,
    ...over,
  } satisfies AdminSaleReadinessRow;
}

/**
 * One sale closing its lots and the ones coming up; with `twoLive`, a second sale is running too,
 * still before its first lot (the strip's other wording). The harness draws one live sale, which is
 * the height of the strip's skeleton.
 */
export function liveAndUpcomingSales(
  viewer: WorkSectionViewerId,
  options: { twoLive?: boolean } = {},
): readonly AdminSaleReadinessRow[] {
  // Money arrives only for people with finance access: the field is absent, never 0.
  const money = viewer === "finance";
  return [
    sale({
      saleId: "coins-dec",
      title: "Coins, Medals and Banknotes",
      status: "live",
      department: "coins-medals",
      startTime: at(-DAY),
      closesAt: at(60),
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
      consoleHref: "/admin/saleroom/coins-dec",
    }),
    options.twoLive
      ? sale({
          saleId: "watches-dec",
          title: "Watches and Fine Jewellery",
          status: "live",
          department: "watches-clocks",
          startTime: at(-DAY),
          closesAt: at(3 * 60 + 28),
          lotsTotal: 120,
          lotsPublished: 120,
          daysToStart: -1,
          live: {
            firstLotClosesAt: at(3 * 60 + 28),
            lot: null,
            sold: null,
            bids: 412,
            bidders: 96,
          },
          consoleHref: "/admin/saleroom/watches-dec",
        })
      : sale({
          saleId: "watches-dec",
          title: "Watches and Fine Jewellery",
          department: "watches-clocks",
          startTime: at(5 * DAY - 272),
          daysToStart: 5,
          lotsTotal: 120,
          lotsPublished: 120,
        }),
    sale({
      saleId: "art-jan",
      title: "Modern and Contemporary Art",
      department: "paintings",
      startTime: at(3 * DAY - 272),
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
      startTime: at(18 * DAY - 272),
      daysToStart: 18,
      lotsTotal: 60,
      lotsPublished: 60,
    }),
    sale({
      saleId: "motor-jan",
      title: "Motor Cars from the Collection of a Gentleman, Part Two",
      department: "motor-cars",
      runsOn: "atg",
      startTime: at(20 * DAY - 272),
      daysToStart: 20,
      lotsTotal: 40,
      lotsPublished: 40,
    }),
    sale({
      saleId: "jewel-feb",
      title: "Jewellery",
      department: "jewellery",
      startTime: at(34 * DAY - 272),
      daysToStart: 34,
      lotsTotal: 90,
      lotsPublished: 12,
    }),
  ];
}

const queue = (
  id: string,
  label: string,
  count: number,
  href: string,
  over: Partial<HomeQueueDto> = {},
): HomeQueueDto => ({ id, label, count, href, tone: "neutral", legal: false, ...over });

const QUEUES: Readonly<Record<WorkSectionViewerId, readonly HomeQueueDto[]>> = {
  clerk: [
    queue("telephone_bookings", "telephone bookings to confirm", 4, "/admin/saleroom", {
      tone: "warning",
      oldestAgeMinutes: 26 * 60,
    }),
    queue("onboarding_issues", "onboarding issues", 2, "/admin/onboarding-issues", {
      oldestAgeMinutes: 3 * DAY,
    }),
  ],
  specialist: [
    queue("submissions", "submissions under review", 6, "/admin/submissions", {
      tone: "warning",
      oldestAgeMinutes: 4 * DAY,
    }),
    queue("condition_reports", "condition reports to do", 3, "/admin/condition-reports", {
      oldestAgeMinutes: 2 * DAY - 60,
    }),
    queue("withdrawals", "lot withdrawals to review", 1, "/admin/lots", { oldestAgeMinutes: 90 }),
  ],
  finance: [
    queue("failed_payouts", "failed payouts", 2, "/admin/payouts", {
      tone: "danger",
      oldestAgeMinutes: 2 * DAY,
    }),
    queue("disputes", "disputes open", 1, "/admin/disputes", {
      tone: "danger",
      oldestAgeMinutes: 5 * DAY,
    }),
    queue(
      "manual_review",
      "payments waiting for manual review",
      31,
      "/admin/payments?manualReview=1",
      {
        tone: "warning",
        oldestAgeMinutes: 6 * DAY,
      },
    ),
  ],
  readOnly: [
    queue("data_requests", "data requests due or overdue", 2, "/admin/compliance/data-requests", {
      tone: "danger",
      legal: true,
      oldestAgeMinutes: 9 * DAY,
    }),
    queue("failed_payouts", "failed payouts", 2, "/admin/payouts", {
      tone: "danger",
      oldestAgeMinutes: 2 * DAY,
    }),
    queue(
      "manual_review",
      "payments waiting for manual review",
      31,
      "/admin/payments?manualReview=1",
      {
        tone: "warning",
        oldestAgeMinutes: 6 * DAY,
      },
    ),
    queue("submissions", "submissions under review", 6, "/admin/submissions", {
      tone: "warning",
      oldestAgeMinutes: 4 * DAY,
    }),
    queue("aml", "AML screenings waiting for review", 5, "/admin/compliance/aml", {
      oldestAgeMinutes: 20 * 60,
    }),
    queue("lot_fulfilment", "lots to fulfil", 14, "/admin/lot-fulfilment", {
      oldestAgeMinutes: 2 * DAY,
    }),
    queue("inbox", "client messages waiting for you", 3, "/admin/inbox", { oldestAgeMinutes: 95 }),
    queue("collections", "collections today", 4, "/admin/collections"),
  ],
};

const ASSIGNED: Readonly<Record<WorkSectionViewerId, HomeSummaryDto["assigned"]>> = {
  clerk: {
    total: 2,
    overdue: 0,
    href: "/admin/works?assignment=mine",
    items: [
      {
        id: "t1",
        title: "Confirm telephone lines for Coins and Medals",
        subtitle: "Coins, Medals and Banknotes",
        href: "/admin/works?item=t1",
        dueAt: at(2 * 60 + 28),
        overdue: false,
      },
      {
        id: "t2",
        title: "Check absentee bids on lots 40 to 60",
        subtitle: null,
        href: "/admin/works?item=t2",
        dueAt: at(DAY),
        overdue: false,
      },
    ],
  },
  specialist: {
    total: 8,
    overdue: 1,
    href: "/admin/works?assignment=mine",
    items: [
      {
        id: "t3",
        title: "Write the catalogue note for lot 112",
        subtitle: "Watches and Fine Jewellery",
        href: "/admin/works?item=t3",
        dueAt: at(-2 * DAY),
        overdue: true,
      },
      {
        id: "t4",
        title: "Review submission from M. Okafor",
        subtitle: "Paintings",
        href: "/admin/works?item=t4",
        dueAt: at(2 * 60 + 28),
        overdue: false,
      },
      {
        id: "t5",
        title: "Photograph the Vacheron pieces",
        subtitle: null,
        href: "/admin/works?item=t5",
        dueAt: at(DAY),
        overdue: false,
      },
    ],
  },
  finance: {
    total: 5,
    overdue: 0,
    href: "/admin/works?assignment=mine",
    items: [
      {
        id: "t6",
        title: "Retry the failed payout to Hartley & Co",
        subtitle: "Payouts",
        href: "/admin/works?item=t6",
        dueAt: at(60),
        overdue: false,
      },
      {
        id: "t7",
        title: "Reply to the dispute on invoice 20418",
        subtitle: "Disputes",
        href: "/admin/works?item=t7",
        dueAt: at(DAY),
        overdue: false,
      },
      {
        id: "t8",
        title: "Review the five payments in manual review over 5 days",
        subtitle: null,
        href: "/admin/works?item=t8",
        dueAt: at(3 * DAY),
        overdue: false,
      },
    ],
  },
  readOnly: null,
};

function summaryFor(viewer: WorkSectionViewerId): HomeSummaryDto {
  const queues = QUEUES[viewer];
  return {
    generatedAt: WORK_SECTIONS_NOW.toISOString(),
    viewer: { viewOnly: viewer === "readOnly", department: null },
    queues: [...queues],
    queueTotal: queues.reduce((sum, q) => sum + q.count, 0),
    assigned: ASSIGNED[viewer],
    liveSales: 2,
    unavailable: [],
    // One counter that failed: its row stays, with a dash, never a 0.
    unavailableQueues: viewer === "finance" ? ["purchase_problems"] : [],
  };
}

const event = (
  id: string,
  atIso: string,
  title: string,
  over: Partial<HomeTodayEventDto> = {},
): HomeTodayEventDto => ({ id, at: atIso, title, kind: "other", type: "collections", ...over });

const EVENTS: Readonly<Record<string, HomeTodayEventDto>> = {
  collection: event("e1", "2026-12-21T09:00:00Z", "Collections: Mayfair", {
    detail: "Watches",
    type: "collections",
  }),
  winePast: event("e2", "2026-12-21T10:30:00Z", "Coins, Medals and Banknotes opens", {
    kind: "sale",
    type: "sale_opens",
  }),
  dataRequest: event("e3", "2026-12-21T15:00:00Z", "Data request due: J. Moore", {
    detail: "Subject access",
    kind: "legal",
    type: "data_request_due",
    href: "/admin/compliance/data-requests",
  }),
  watchesOpens: event("e4", "2026-12-21T17:00:00Z", "Watches and Fine Jewellery closes", {
    detail: "First lot at 18:00",
    kind: "sale",
    live: true,
    type: "first_lot_closes",
    href: "/admin/sales/watches-dec",
  }),
  phones: event("e5", "2026-12-21T17:30:00Z", "Telephone lines open", {
    detail: "Lines 1 to 6",
    type: "telephone_bidding",
  }),
  dispute: event("e6", "2026-12-21T18:00:00Z", "Dispute reply due: invoice 20418", {
    kind: "legal",
    type: "dispute_due",
    href: "/admin/disputes",
  }),
  soho: event("e7", "2026-12-21T19:00:00Z", "Collections: Soho", { type: "collections" }),
};

const TODAY_EVENTS: Readonly<Record<WorkSectionViewerId, readonly string[]>> = {
  clerk: ["winePast", "watchesOpens", "phones"],
  specialist: ["collection", "winePast", "watchesOpens", "soho"],
  finance: ["winePast", "watchesOpens", "dispute", "soho"],
  readOnly: ["collection", "winePast", "dataRequest", "watchesOpens", "phones", "dispute", "soho"],
};

function todayFor(viewer: WorkSectionViewerId): HomeTodayDto {
  const events = TODAY_EVENTS[viewer].map((key) => EVENTS[key] as HomeTodayEventDto);
  return {
    generatedAt: WORK_SECTIONS_NOW.toISOString(),
    timeZone: "Europe/London",
    date: "2026-12-21",
    events,
    total: events.length,
    unavailable: [],
  } as HomeTodayDto;
}

/** The loaders a viewer's Home would have in each state: real data, nothing yet, or every read failing. */
export function workSectionLoaders(
  viewer: WorkSectionViewerId,
  state: WorkSectionState,
): HomeLoaders {
  const failing = async () => HOME_UNAVAILABLE;
  if (state === "failed") {
    return { metrics: failing, summary: failing, today: failing, sales: failing };
  }
  const empty = state === "empty";
  return {
    metrics: failing,
    summary: async () =>
      homeReady<HomeSummaryDto>(
        empty
          ? {
              ...summaryFor(viewer),
              queues: [],
              queueTotal: 0,
              assigned: null,
              liveSales: 0,
              unavailableQueues: [],
            }
          : summaryFor(viewer),
      ),
    today: async () =>
      homeReady<HomeTodayDto>(
        empty ? { ...todayFor(viewer), events: [], total: 0 } : todayFor(viewer),
      ),
    sales: async () => homeReady(empty ? [] : liveAndUpcomingSales(viewer)),
  };
}
