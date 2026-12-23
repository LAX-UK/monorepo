import {
  ADMIN_NAV_BADGE_KEYS,
  type AdminNavBadgeKey,
  type HomeQueueTones,
} from "@auction/validators";

/**
 * Every count a menu badge is drawn from. The keys are the registry's (`ADMIN_NAV_BADGE_KEYS`),
 * so a badge cannot be added here without Home answering for it (a queue, or a named exclusion).
 *
 * - Shared counts come from `/admin/nav-counts`; the rest are per person and added by the layout.
 * - The API answers `null` for a counter that could not be read, never 0. `readNavCounts` turns it
 *   into 0 here, which draws no badge: a failed counter is a missing badge, not a number.
 * - `inboxWaitingForYou`: unanswered client messages the signed-in person has (per person);
 *   `inboxOverdueForYou` how many of them are past their reply time.
 * - `worksAssignedToYou`/`worksOverdueForYou`: open Works tasks assigned to the person, and how
 *   many are overdue, from the API's one counting function.
 * - `enquiriesWaiting`/`enquiriesLate`: new enquiries on the person's queue, and the late ones.
 * - `dataRequestsDueSoon`/`dataRequestsOverdue`: open data requests due within 7 days, and overdue.
 * - `privateSalesAttention`/`privateSalesUrgent`: settled private sales the register does not show
 *   as sold, and the urgent ones among them.
 * - `collectionsToHandOver`: collections booked for today that staff have yet to hand over.
 * - `failedJobsNeedsReview`: background jobs that ran out of attempts and wait for review.
 */
export type AdminNavCounts = { [K in AdminNavBadgeKey]: number } & {
  /** The tone the API drew each age-tracked queue in, the one its Needs you row has. */
  tones?: HomeQueueTones;
};

export const EMPTY_ADMIN_NAV_COUNTS: AdminNavCounts = {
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
  inboxWaitingForYou: 0,
  inboxOverdueForYou: 0,
  worksAssignedToYou: 0,
  worksOverdueForYou: 0,
  enquiriesWaiting: 0,
  enquiriesLate: 0,
  purchaseProblemsOpen: 0,
  dataRequestsDueSoon: 0,
  dataRequestsOverdue: 0,
  privateSalesAttention: 0,
  privateSalesUrgent: 0,
  failedJobsNeedsReview: 0,
  deliveriesWaiting: 0,
};

/**
 * What the API's `/admin/nav-counts` sent, as counts the menu can draw. A counter that failed is
 * `null` there and has no badge here; a number is taken as it is; anything else is left at 0.
 */
export function readNavCounts(raw: unknown): AdminNavCounts {
  if (raw === null || typeof raw !== "object") return EMPTY_ADMIN_NAV_COUNTS;
  const data = raw as Record<string, unknown>;
  const counts: AdminNavCounts = { ...EMPTY_ADMIN_NAV_COUNTS };
  for (const key of ADMIN_NAV_BADGE_KEYS) {
    const value = data[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) counts[key] = value;
  }
  const tones = data.tones;
  return tones !== null && typeof tones === "object"
    ? { ...counts, tones: tones as NonNullable<AdminNavCounts["tones"]> }
    : counts;
}
