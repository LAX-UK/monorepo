import { adminRoutes } from "@auction/types";
import { z } from "zod";
import { HOME_METRICS_TIME_ZONE } from "./admin-home-metrics.js";

/**
 * What needs people on the Bid admin home: `GET /admin/home/summary` (the queues and the work
 * assigned to you) and `GET /admin/home/today` (today's timeline).
 *
 * Nothing is formatted here. Times are ISO instants (the page words them in London time), ages are
 * whole minutes, and a figure that could not be read is left out, never 0. Queue shapes follow the
 * staff kit's `AttentionList` item and today's events its `AgendaTimeline` event, so the page maps
 * them without guessing.
 */

// ---------------------------------------------------------------------------------------------
// Tone: urgency is earned
// ---------------------------------------------------------------------------------------------

/** The tones the kit's count chips and menu badges draw. */
export const HOME_QUEUE_TONES = ["neutral", "warning", "danger"] as const;
export type HomeQueueTone = (typeof HOME_QUEUE_TONES)[number];
export const homeQueueToneSchema = z.enum(HOME_QUEUE_TONES);

/**
 * How a queue earns its tone. Red only when a legal or agreed deadline has passed; amber past our
 * own target; everything else neutral.
 *
 * - `deadline`: some items carry a legal or agreed due date (a data request, a dispute reply-by).
 *   Red once any of them is past it.
 * - `failed`: the work is a failure that was already due (a failed payout). Red while any remain.
 * - `target`: our own target for how long an item may wait. Amber once the oldest has waited longer,
 *   or once the counter itself reports items past their reply time (`pastTarget`); a null target
 *   means only the counter's own late count counts.
 * - `neutral`: no deadline and no target.
 */
export type HomeQueueToneRule =
  | { kind: "deadline" }
  | { kind: "failed" }
  | { kind: "target"; targetMinutes: number | null }
  | { kind: "neutral" };

export type HomeQueueToneInput = {
  count: number;
  /** How long the oldest item has waited, in whole minutes; null when unknown. */
  oldestAgeMinutes: number | null;
  /** How many items are past a legal or agreed deadline. */
  pastDeadline: number;
  /** How many items are past our own reply time, when the counter itself knows (enquiries, inbox). */
  pastTarget?: number;
};

/** The tone of one queue. The menu badge and the Needs you row both use this, so they agree. */
export function homeQueueTone(rule: HomeQueueToneRule, input: HomeQueueToneInput): HomeQueueTone {
  if (input.count <= 0) return "neutral";
  switch (rule.kind) {
    case "failed":
      return "danger";
    case "deadline":
      return input.pastDeadline > 0 ? "danger" : "neutral";
    case "target": {
      if ((input.pastTarget ?? 0) > 0) return "warning";
      return rule.targetMinutes !== null &&
        input.oldestAgeMinutes !== null &&
        input.oldestAgeMinutes > rule.targetMinutes
        ? "warning"
        : "neutral";
    }
    case "neutral":
      return "neutral";
  }
}

const HOUR = 60;

/** Every queue Needs you can show, one per menu badge that counts work. */
export const HOME_QUEUE_IDS = [
  "failed_payouts",
  "data_requests",
  "disputes",
  "manual_review",
  "aml",
  "source_of_funds",
  "submissions",
  "condition_reports",
  "telephone_bookings",
  "lot_fulfilment",
  "deliveries",
  "collections",
  "withdrawals",
  "onboarding_issues",
  "purchase_problems",
  "stripe_requirements",
  "failed_jobs",
  "artists",
  "inbox",
  "enquiries",
  "private_sales",
] as const;
export type HomeQueueId = (typeof HOME_QUEUE_IDS)[number];

/**
 * How each queue earns its tone, once. The API draws Needs you rows and the menu's tones from it,
 * and the web computes the menu badges of per-person counts from it, so the two always agree.
 * Red only past a legal or agreed deadline; amber past our own target; everything else neutral.
 */
export const HOME_QUEUE_RULES: Record<HomeQueueId, HomeQueueToneRule> = {
  failed_payouts: { kind: "failed" },
  data_requests: { kind: "deadline" },
  disputes: { kind: "deadline" },
  manual_review: { kind: "target", targetMinutes: 48 * HOUR },
  aml: { kind: "neutral" },
  source_of_funds: { kind: "neutral" },
  submissions: { kind: "target", targetMinutes: 72 * HOUR },
  condition_reports: { kind: "target", targetMinutes: 48 * HOUR },
  telephone_bookings: { kind: "target", targetMinutes: 24 * HOUR },
  lot_fulfilment: { kind: "neutral" },
  deliveries: { kind: "neutral" },
  collections: { kind: "neutral" },
  withdrawals: { kind: "neutral" },
  onboarding_issues: { kind: "neutral" },
  purchase_problems: { kind: "neutral" },
  stripe_requirements: { kind: "neutral" },
  failed_jobs: { kind: "neutral" },
  artists: { kind: "neutral" },
  // A reply is owed within our own time: amber once the counter reports one late.
  inbox: { kind: "target", targetMinutes: null },
  enquiries: { kind: "target", targetMinutes: null },
  // Settled deals whose artwork is not yet shown as sold: urgent ones are past an agreed date.
  private_sales: { kind: "deadline" },
};

/**
 * What each queue is called and where it opens: one table the API's queue definitions and the web
 * both read, so a queue whose count could not be read still has its words and its link. The count
 * is the length of the list the `href` opens.
 */
export const HOME_QUEUE_COPY: Readonly<Record<HomeQueueId, { label: string; href: string }>> = {
  failed_payouts: { label: "failed payouts", href: "/admin/payouts" },
  data_requests: { label: "data requests due or overdue", href: "/admin/compliance/data-requests" },
  disputes: { label: "disputes open", href: "/admin/disputes" },
  manual_review: {
    label: "payments waiting for manual review",
    href: adminRoutes.payments.manualReview(),
  },
  aml: { label: "AML screenings waiting for review", href: adminRoutes.aml.list() },
  source_of_funds: {
    label: "source of funds cases waiting",
    href: adminRoutes.sourceOfFunds.list(),
  },
  submissions: { label: "submissions under review", href: "/admin/submissions" },
  condition_reports: {
    label: "condition reports to do",
    href: adminRoutes.conditionReports.list(),
  },
  telephone_bookings: { label: "telephone bookings to confirm", href: "/admin/saleroom" },
  lot_fulfilment: { label: "lots to fulfil", href: adminRoutes.lotFulfilment.list() },
  deliveries: { label: "buyers waiting for a delivery price", href: "/admin/deliveries" },
  collections: { label: "collections today", href: "/admin/collections" },
  withdrawals: { label: "lot withdrawals to review", href: adminRoutes.lots.list() },
  onboarding_issues: { label: "onboarding issues", href: adminRoutes.onboardingIssues() },
  purchase_problems: {
    label: "purchase problems nobody has taken on",
    href: adminRoutes.purchaseProblems.list(),
  },
  stripe_requirements: {
    label: "accounts with Stripe requirements due",
    href: "/admin/legal-entities",
  },
  failed_jobs: { label: "failed jobs waiting for review", href: "/admin/failed-jobs" },
  artists: { label: "artists waiting for review", href: "/admin/artists" },
  inbox: { label: "client messages waiting for you", href: "/admin/inbox" },
  enquiries: { label: "new enquiries waiting", href: "/admin/enquiries" },
  private_sales: {
    label: "private sales waiting for the register",
    href: adminRoutes.privateSales.needsAttention(),
  },
};

/**
 * Every count the menu draws a badge from, across the shared nav counts and the per-person ones the
 * web adds. Each one is either a Home queue or listed with the reason it is not one, so a new badge
 * cannot be added to the menu without Home answering for it.
 */
export const ADMIN_NAV_BADGE_KEYS = [
  "submissionsPending",
  "artistsPending",
  "conditionReportsPending",
  "manualReviewCount",
  "onboardingIssuesTotal",
  "lotFulfilmentPending",
  "collectionsToHandOver",
  "withdrawalsPending",
  "disputesOpen",
  "payoutsFailed",
  "saleroomLiveCount",
  "invitationsPending",
  "draftSalesNeedingSetup",
  "draftLotsMissingPhotos",
  "amlScreeningsPending",
  "sourceOfFundsPending",
  "telephoneBookingsPending",
  "legalEntityStripeRequirementsCount",
  "failedJobsNeedsReview",
  "inboxWaitingForYou",
  "inboxOverdueForYou",
  "worksAssignedToYou",
  "worksOverdueForYou",
  "enquiriesWaiting",
  "enquiriesLate",
  "purchaseProblemsOpen",
  "dataRequestsDueSoon",
  "dataRequestsOverdue",
  "privateSalesAttention",
  "privateSalesUrgent",
  "deliveriesWaiting",
] as const;
export type AdminNavBadgeKey = (typeof ADMIN_NAV_BADGE_KEYS)[number];

export type HomeNavBadge =
  | { queue: HomeQueueId }
  | {
      /** Not a Needs you queue, and why. */
      excluded: string;
    };

export const HOME_NAV_BADGES: Record<AdminNavBadgeKey, HomeNavBadge> = {
  submissionsPending: { queue: "submissions" },
  artistsPending: { queue: "artists" },
  conditionReportsPending: { queue: "condition_reports" },
  manualReviewCount: { queue: "manual_review" },
  onboardingIssuesTotal: { queue: "onboarding_issues" },
  lotFulfilmentPending: { queue: "lot_fulfilment" },
  collectionsToHandOver: { queue: "collections" },
  withdrawalsPending: { queue: "withdrawals" },
  disputesOpen: { queue: "disputes" },
  payoutsFailed: { queue: "failed_payouts" },
  saleroomLiveCount: { excluded: "Sales running now are the Live strip, not work waiting." },
  invitationsPending: {
    excluded: "Invitations sent and not yet accepted wait on the invitee, not on staff.",
  },
  draftSalesNeedingSetup: {
    excluded: "Drawn as each sale's blockers in the Sales block, not as a queue.",
  },
  draftLotsMissingPhotos: {
    excluded: "Drawn as each sale's blockers in the Sales block, not as a queue.",
  },
  amlScreeningsPending: { queue: "aml" },
  sourceOfFundsPending: { queue: "source_of_funds" },
  telephoneBookingsPending: { queue: "telephone_bookings" },
  legalEntityStripeRequirementsCount: { queue: "stripe_requirements" },
  failedJobsNeedsReview: { queue: "failed_jobs" },
  inboxWaitingForYou: { queue: "inbox" },
  inboxOverdueForYou: { queue: "inbox" },
  worksAssignedToYou: { excluded: "Shown as Assigned to you, beside Needs you." },
  worksOverdueForYou: { excluded: "Shown as Assigned to you, beside Needs you." },
  enquiriesWaiting: { queue: "enquiries" },
  enquiriesLate: { queue: "enquiries" },
  purchaseProblemsOpen: { queue: "purchase_problems" },
  dataRequestsDueSoon: { queue: "data_requests" },
  dataRequestsOverdue: { queue: "data_requests" },
  privateSalesAttention: { queue: "private_sales" },
  privateSalesUrgent: { queue: "private_sales" },
  deliveriesWaiting: { queue: "deliveries" },
};

/** The tones the menu is told, by queue, so a badge is drawn in the colour its Needs you row is. */
export type HomeQueueTones = Partial<Record<HomeQueueId, HomeQueueTone>>;

const TONE_RANK: Record<HomeQueueTone, number> = { danger: 0, warning: 1, neutral: 2 };

type Rankable = {
  tone: HomeQueueTone;
  count: number;
  oldestAgeMinutes?: number | null | undefined;
};

/** Most urgent first: red, then amber, then neutral; within a tone the oldest, then the biggest. */
export function compareHomeQueues(a: Rankable, b: Rankable): number {
  const tone = TONE_RANK[a.tone] - TONE_RANK[b.tone];
  if (tone !== 0) return tone;
  const ageA = a.oldestAgeMinutes ?? -1;
  const ageB = b.oldestAgeMinutes ?? -1;
  if (ageA !== ageB) return ageB - ageA;
  return b.count - a.count;
}

// ---------------------------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------------------------

/** The most queues the Needs you card draws; the response carries every queue with work in it. */
export const HOME_ATTENTION_ROWS = 7;
/** The most rows Assigned to you draws. */
export const HOME_ASSIGNED_ROWS = 3;

export const homeQueueSchema = z.object({
  /** Stable id of the queue, one per menu badge. */
  id: z.string(),
  /** What is waiting, without the number: "payments waiting for manual review". */
  label: z.string(),
  /** How many. The same number as the menu badge. */
  count: z.number().int().positive(),
  /** The list that count is the length of. */
  href: z.string(),
  /** When the oldest item started waiting; absent where the source does not record it. */
  oldestAt: z.string().optional(),
  /** How long the oldest has waited, in whole minutes, at `generatedAt`. */
  oldestAgeMinutes: z.number().int().nonnegative().optional(),
  /** The next legal or agreed due time among the items; absent when none has one. */
  dueAt: z.string().optional(),
  tone: homeQueueToneSchema,
  /** Past a legal date: the row and the menu carry a warning icon. */
  legal: z.boolean(),
});
export type HomeQueueDto = z.infer<typeof homeQueueSchema>;

export const homeAssignedItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  subtitle: z.string().nullable(),
  href: z.string(),
  /** When it is due; null when it has no due time. */
  dueAt: z.string().nullable(),
  overdue: z.boolean(),
});
export type HomeAssignedItemDto = z.infer<typeof homeAssignedItemSchema>;

export const homeAssignedSchema = z.object({
  /** Open tasks assigned to you. */
  total: z.number().int().nonnegative(),
  /** How many of them are past their due time. */
  overdue: z.number().int().nonnegative(),
  /** The most pressing, by due time, at most `HOME_ASSIGNED_ROWS`. */
  items: z.array(homeAssignedItemSchema).max(HOME_ASSIGNED_ROWS),
  /** Where "All 8" goes: Works filtered to Mine. */
  href: z.string(),
});
export type HomeAssignedDto = z.infer<typeof homeAssignedSchema>;

/** The parts of the summary that could not be read; the rest is still true. */
export const HOME_SUMMARY_SECTIONS = ["queues", "assigned"] as const;
export const homeSummarySectionSchema = z.enum(HOME_SUMMARY_SECTIONS);
export type HomeSummarySection = z.infer<typeof homeSummarySectionSchema>;

export const homeSummarySchema = z.object({
  generatedAt: z.string(),
  viewer: z.object({
    /** Read-only staff see the house, marked View only, and get nothing to act on. */
    viewOnly: z.boolean(),
    /** The department on the person's staff record; null until one is set. */
    department: z.string().nullable(),
  }),
  /** Every queue with work in it that the person may open, most urgent first. */
  queues: z.array(homeQueueSchema),
  /** The sum of the queue counts: "All 50 in Works". */
  queueTotal: z.number().int().nonnegative(),
  /** Null when nothing is assigned, and for view-only staff, so the page leaves the block out. */
  assigned: homeAssignedSchema.nullable(),
  /** Sales running now. */
  liveSales: z.number().int().nonnegative(),
  /** Sections that failed to read; their figures are absent, not zero. */
  unavailable: z.array(homeSummarySectionSchema),
  /** Queues the person may open whose count could not be read: the page shows "—", never 0. */
  unavailableQueues: z.array(z.enum(HOME_QUEUE_IDS)).default([]),
});
export type HomeSummaryDto = z.infer<typeof homeSummarySchema>;

// ---------------------------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------------------------

export const HOME_TODAY_EVENT_TYPES = [
  "sale_opens",
  "first_lot_closes",
  "sale_closes",
  "collections",
  "telephone_bidding",
  "dispute_due",
  "data_request_due",
] as const;
export const homeTodayEventTypeSchema = z.enum(HOME_TODAY_EVENT_TYPES);
export type HomeTodayEventType = z.infer<typeof homeTodayEventTypeSchema>;

/** The timeline's most events in one response; `total` says how many there are. */
export const HOME_TODAY_MAX_EVENTS = 50;

export const homeTodayEventSchema = z.object({
  id: z.string(),
  /** ISO instant; the page shows it in London time. */
  at: z.string(),
  title: z.string(),
  detail: z.string().optional(),
  /** `legal` is a legal deadline, `sale` a sale opening or closing; the rest are `other`. */
  kind: z.enum(["legal", "sale", "other"]),
  /** A sale that is live now. */
  live: z.boolean().optional(),
  /** Already over at `generatedAt`: the timeline draws it muted. */
  past: z.boolean().optional(),
  href: z.string().optional(),
  /** What the event is, for icons and filters. */
  type: homeTodayEventTypeSchema,
});
export type HomeTodayEventDto = z.infer<typeof homeTodayEventSchema>;

export const homeTodaySchema = z.object({
  generatedAt: z.string(),
  timeZone: z.literal(HOME_METRICS_TIME_ZONE),
  /** Today in London, "YYYY-MM-DD". */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Events from the start of the London day to the end of it, earliest first. */
  events: z.array(homeTodayEventSchema).max(HOME_TODAY_MAX_EVENTS),
  /** How many events there are in all, which may exceed what is listed. */
  total: z.number().int().nonnegative(),
  /** Kinds of event that could not be read; their events are absent, not "nothing scheduled". */
  unavailable: z.array(z.enum(["sales", "collections", "disputes", "data_requests"])).default([]),
});
export type HomeTodayDto = z.infer<typeof homeTodaySchema>;
