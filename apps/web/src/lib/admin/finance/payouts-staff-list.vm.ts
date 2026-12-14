import { buildListHref } from "@/lib/admin/admin-list-params";
import { poundsToPenceOrNull } from "@/lib/admin/seller-proceeds/pounds";
import { staffStatus } from "@/lib/admin/staff-kit-status";
import type { AdminPayoutListSummary } from "@/lib/data/http/admin-payouts.shared";
import type { AdminPayoutRow } from "@/lib/data/http/admin.server";
import { formatPayoutReference, payoutTakesLines } from "@auction/domain";
import {
  type AttentionStripItem,
  type Metric,
  type SortState,
  type DataView as StaffDataView,
  type StatusPresentation,
  decodeSort,
  encodeSort,
  formatStaffDate,
  formatStaffDateTime,
  formatStaffMoney,
  parsePoundsToPence,
} from "@auction/staff-ui";
import { type PayoutStatus, payoutStatuses } from "@auction/types";

export const PAYOUTS_LIST_PATH = "/admin/payouts";

export type PayoutsListSearch = Record<string, string | string[] | undefined>;

/** "£4,140.00" from the API's pounds string; the raw text when it is not a plain amount. */
export function formatPayoutAmount(amount: string, currency = "GBP"): string {
  const pence = poundsToPenceOrNull(amount);
  return pence === null ? amount : formatStaffMoney(pence, currency);
}

/** One payout as the staff list shows it; plain data, so it crosses to the client as is. */
export type PayoutsStaffRow = {
  id: string;
  /** The reference people quote, such as PO-2026-3FA9C1D2; the id stays the address. */
  reference: string;
  legalEntityId: string;
  /** The seller's name; a short reference when the name could not be looked up. */
  seller: string;
  /** "1 Oct 2026 – 31 Oct 2026". */
  period: string;
  periodStart: string;
  /** The hammer of the sales paid; empty on a payout paid under the old rule. */
  hammer: string;
  /** Paid before payouts followed the signed agreement: its figures are as paid. */
  oldRule: boolean;
  gross: string;
  platformFee: string;
  stripeFee: string;
  net: string;
  netPence: number | null;
  status: PayoutStatus;
  statusPresentation: StatusPresentation;
  stripeTransferId: string | null;
  failureReason: string | null;
  statementError: string | null;
  /** When the money went out; null until the payout is paid, and for one never paid. */
  paidAt: string | null;
  createdAt: string;
  /** Money moves out only while the payout is open (scheduled or in transit). */
  canMarkPaid: boolean;
  canAdjust: boolean;
  /** Reversal is a bookkeeping step for payouts that are paid or on their way. */
  canReverse: boolean;
  /**
   * The reconcile flagged this `sending` payout: a transfer on it has been unknown for a day, so it
   * may exist at Stripe. Staff wait for it to be settled; Retry is not offered for it.
   */
  needsAttention: boolean;
  /** When it was flagged, as staff dates read ("Tue 8 Dec, 10:00 GMT"); null when not flagged. */
  needsAttentionSince: string | null;
  /** A transfer on a `sending` payout is pending or of unknown outcome: nothing can be retried yet. */
  waitingOnStripe: boolean;
  /** The send of a `sending` payout is not moving (untouched for 15 minutes; a requeue by the sweep counts as activity). */
  stalled: boolean;
  /**
   * Staff may send what has not gone out: a failed payout, or a `sending` one that has stalled with
   * no transfer waiting on Stripe. The server decides again under the payout's lock.
   */
  canRetryTransfer: boolean;
  /** What a retry sends, "£943.00": the net no live transfer covers; the net when it is not known. */
  retryAmount: string;
  /** A blocked payout waits on staff: adopt the Stripe transfer or release it for a retry. */
  canResolveBlocked: boolean;
};

/** Only a payout still `sending` can be flagged; the flag is cleared when it settles or restarts. */
export function payoutNeedsAttention(
  row: Pick<AdminPayoutRow, "status" | "sendNeedsAttentionAt">,
): boolean {
  return row.status === "sending" && Boolean(row.sendNeedsAttentionAt);
}

/**
 * A payout can be retried when its transfer failed, or its send has stalled with no transfer
 * waiting on Stripe's answer. A flagged payout has a transfer unknown for a day, so it is waiting
 * on Stripe and is not offered Retry.
 */
export function payoutCanRetryTransfer(
  row: Pick<AdminPayoutRow, "status" | "sendStalled" | "sendWaitingOnStripe">,
): boolean {
  return (
    row.status === "failed" ||
    (row.status === "sending" && row.sendStalled === true && row.sendWaitingOnStripe !== true)
  );
}

export function presentPayoutStatus(status: PayoutStatus): StatusPresentation {
  return staffStatus("payout", status);
}

/** Settlements that cover everything up to a date store the epoch as their start. */
const OPEN_PERIOD_START_BEFORE_MS = 86_400_000;

export function payoutPeriod(start: string, end: string): string {
  const startMs = Date.parse(start);
  if (Number.isNaN(startMs) || startMs < OPEN_PERIOD_START_BEFORE_MS) {
    return `Up to ${formatStaffDate(end)}`;
  }
  return `${formatStaffDate(start)} – ${formatStaffDate(end)}`;
}

/** A short reference for a seller whose name is not known. */
function sellerFallback(legalEntityId: string): string {
  return `Seller ${legalEntityId.slice(0, 8)}`;
}

/**
 * The date a payout was paid. Only a paid payout (or one being clawed back after it was paid)
 * has one: a scheduled, in-transit, failed or reversed payout shows none, even when the row
 * carries an older processing time.
 */
export function payoutPaidAt(row: Pick<AdminPayoutRow, "status" | "processedAt">): string | null {
  return row.status === "paid" || row.status === "clawback_pending" ? row.processedAt : null;
}

export function toPayoutsStaffRows(
  rows: readonly AdminPayoutRow[],
  sellerNames: ReadonlyMap<string, string> = new Map(),
): PayoutsStaffRow[] {
  return rows.map((row) => {
    const open = row.status === "scheduled" || row.status === "in_transit";
    return {
      id: row.id,
      reference: formatPayoutReference({ id: row.id, periodEnd: new Date(row.periodEnd) }),
      legalEntityId: row.legalEntityId,
      seller:
        row.legalEntityName ??
        sellerNames.get(row.legalEntityId) ??
        sellerFallback(row.legalEntityId),
      period: payoutPeriod(row.periodStart, row.periodEnd),
      periodStart: row.periodStart,
      hammer: row.hammerAmount ? formatPayoutAmount(row.hammerAmount, row.currency) : "",
      oldRule: !row.hammerAmount,
      gross: formatPayoutAmount(row.grossAmount, row.currency),
      platformFee: formatPayoutAmount(row.platformFee, row.currency),
      stripeFee: formatPayoutAmount(row.stripeFee, row.currency),
      net: formatPayoutAmount(row.netAmount, row.currency),
      netPence: poundsToPenceOrNull(row.netAmount),
      status: row.status,
      statusPresentation: presentPayoutStatus(row.status),
      stripeTransferId: row.stripeTransferId,
      failureReason: row.failureReason,
      statementError: row.statementGenerationError,
      paidAt: payoutPaidAt(row),
      createdAt: row.createdAt,
      canMarkPaid: open,
      // A line on a payout whose transfer has started, or may have, would not change the money sent.
      canAdjust: payoutTakesLines(row),
      canReverse: row.status === "paid" || row.status === "in_transit",
      needsAttention: payoutNeedsAttention(row),
      needsAttentionSince: payoutNeedsAttention(row)
        ? formatStaffDateTime(row.sendNeedsAttentionAt as string)
        : null,
      waitingOnStripe: row.status === "sending" && row.sendWaitingOnStripe === true,
      stalled: row.status === "sending" && row.sendStalled === true,
      canRetryTransfer: payoutCanRetryTransfer(row),
      retryAmount:
        typeof row.sendUnsentMinor === "number"
          ? formatStaffMoney(row.sendUnsentMinor, row.currency)
          : formatPayoutAmount(row.netAmount, row.currency),
      canResolveBlocked: row.status === "transfer_blocked",
    };
  });
}

/** A link to the payouts list with some of its URL state changed; paging restarts. */
export function payoutsListHref(
  search: PayoutsListSearch,
  patch: Record<string, string | number | null | undefined>,
): string {
  const base: PayoutsListSearch = { ...search };
  for (const key of ["error", "success", "period", "settlement", "payout"]) delete base[key];
  return buildListHref(PAYOUTS_LIST_PATH, base, {
    ...("offset" in patch ? {} : { offset: null }),
    ...patch,
  });
}

/** The list with a payout's panel open (`?payout=`), or closed when `payoutId` is null; keeps the page. */
export function payoutPanelHref(search: PayoutsListSearch, payoutId: string | null): string {
  const base: PayoutsListSearch = { ...search };
  for (const key of ["error", "success", "period", "settlement"]) delete base[key];
  return buildListHref(PAYOUTS_LIST_PATH, base, { payout: payoutId });
}

/** Newest period first, unless the URL says otherwise; the default stays out of the URL. */
export const PAYOUTS_DEFAULT_SORT: SortState = { columnId: "period", direction: "desc" };

const PAYOUTS_SORTABLE = ["period", "net", "paid"] as const;

/** The sort in the URL (`?sort=-net`), or the default for a missing or unknown one. */
export function payoutsSortState(sort: string | string[] | undefined): SortState {
  const decoded = decodeSort(typeof sort === "string" ? sort : sort?.[0]);
  return decoded && (PAYOUTS_SORTABLE as readonly string[]).includes(decoded.columnId)
    ? decoded
    : PAYOUTS_DEFAULT_SORT;
}

/** The list sorted by a column, back on its first page. */
export function payoutsSortHref(search: PayoutsListSearch, sort: SortState): string {
  const isDefault =
    sort.columnId === PAYOUTS_DEFAULT_SORT.columnId &&
    sort.direction === PAYOUTS_DEFAULT_SORT.direction;
  return payoutsListHref(search, { sort: isDefault ? null : encodeSort(sort) });
}

/** The value a column sorts by; null (not paid yet, no net) always sorts last. */
function payoutSortValue(row: PayoutsStaffRow, columnId: string): string | number | null {
  if (columnId === "net") return row.netPence;
  if (columnId === "paid") return row.paidAt;
  return row.periodStart;
}

/**
 * The page of payouts in the URL's order, so the queue panel steps (J and K) in the order the
 * rows are shown. The API does not sort, so the server sorts the rows it loaded, as the browser
 * did before; ties keep the API's order.
 */
export function sortPayoutsStaffRows(
  rows: readonly PayoutsStaffRow[],
  sort: SortState,
): PayoutsStaffRow[] {
  const sign = sort.direction === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = payoutSortValue(a, sort.columnId);
    const y = payoutSortValue(b, sort.columnId);
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return sign * (x < y ? -1 : 1);
  });
}

/** Views that list something other than payouts: held sales, and sales paid under the old rule. */
export type PayoutsSpecialView = "held" | "old_rule";
/** `needs_attention` is the ordinary list, narrowed to the payouts the reconcile flagged. */
export type PayoutsViewId = "all" | PayoutStatus | PayoutsSpecialView | "needs_attention";

const SPECIAL_VIEWS: readonly PayoutsSpecialView[] = ["held", "old_rule"];

export function activePayoutsView(search: PayoutsListSearch): PayoutsViewId {
  const view = typeof search.view === "string" ? search.view : "";
  if ((SPECIAL_VIEWS as readonly string[]).includes(view)) return view as PayoutsSpecialView;
  if (view === "needs_attention") return "needs_attention";
  const status = typeof search.status === "string" ? search.status : "";
  return (payoutStatuses as readonly string[]).includes(status) ? (status as PayoutStatus) : "all";
}

/** The views the desk works from. Other statuses stay reachable from the attention strip. */
export function payoutsViews(search: PayoutsListSearch): StaffDataView[] {
  return [
    { id: "all", label: "All", href: payoutsListHref(search, { status: null, view: null }) },
    ...(["scheduled", "paid"] as const).map((status) => ({
      id: status,
      label: presentPayoutStatus(status).label,
      href: payoutsListHref(search, { status, view: null }),
    })),
    {
      id: "needs_attention",
      label: "Needs attention",
      href: payoutsListHref(search, { status: null, view: "needs_attention" }),
    },
    {
      id: "held",
      label: "Held sales",
      href: payoutsListHref(search, { status: null, view: "held" }),
    },
    {
      id: "old_rule",
      label: "Paid under the old rule",
      href: payoutsListHref(search, { status: null, view: "old_rule" }),
    },
  ];
}

/** Work waiting on the finance desk, each linking to the view that holds it. */
export function payoutsAttention(
  search: PayoutsListSearch,
  summary: AdminPayoutListSummary,
  disputesOpen: number,
): AttentionStripItem[] {
  const failed = summary.readiness.failedCount;
  const flagged = summary.needsAttention;
  const noun = (count: number, one: string, many: string) => (count === 1 ? one : many);
  return [
    {
      id: "failed",
      count: failed,
      label: noun(failed, "payout failed", "payouts failed"),
      href: payoutsListHref(search, { status: "failed" }),
      tone: "danger",
    },
    {
      id: "needs-attention",
      count: flagged,
      label: noun(flagged, "payout needs attention", "payouts need attention"),
      href: payoutsListHref(search, { status: null, view: "needs_attention" }),
      actionLabel: "Review",
      tone: "warning",
    },
    {
      id: "transfer-blocked",
      count: summary.transferBlocked,
      label: noun(
        summary.transferBlocked,
        "payout blocked, needs review",
        "payouts blocked, need review",
      ),
      href: payoutsListHref(search, { status: "transfer_blocked" }),
      actionLabel: "Review",
      tone: "danger",
    },
    {
      id: "clawback",
      count: summary.clawbackPending,
      label: noun(
        summary.clawbackPending,
        "payout needs funds recovered",
        "payouts need funds recovered",
      ),
      href: payoutsListHref(search, { status: "clawback_pending" }),
      actionLabel: "Resolve",
      tone: "danger",
    },
    {
      id: "blockers",
      count: summary.readiness.blockerPayoutCount,
      label: noun(
        summary.readiness.blockerPayoutCount,
        "payout has a settlement blocker",
        "payouts have settlement blockers",
      ),
      href: "/admin/payouts/settlement",
      actionLabel: "Open settlement",
      tone: "warning",
    },
    {
      id: "disputes",
      count: disputesOpen,
      label: noun(disputesOpen, "dispute is open", "disputes are open"),
      href: "/admin/disputes",
      actionLabel: "Resolve",
      tone: "warning",
    },
  ];
}

/** The summary over the payouts that match the current view and filters. */
export function payoutsMetrics(summary: AdminPayoutListSummary): Metric[] {
  const count = new Intl.NumberFormat("en-GB");
  const netPence = poundsToPenceOrNull(summary.totalNet) ?? 0;
  return [
    { id: "scheduled", label: "Scheduled", value: count.format(summary.scheduled) },
    { id: "in-transit", label: "In transit", value: count.format(summary.inTransit) },
    {
      id: "net",
      label: "Net payable",
      value: formatStaffMoney(netPence),
    },
    {
      id: "attention",
      label: "Failed or clawback",
      value: count.format(summary.failed + summary.clawbackPending),
    },
  ];
}

/** The filters in force beyond the status view, as chips, each with the link that removes it. */
export function payoutsFilterChips(
  search: PayoutsListSearch,
  sellerName: string | null,
): Array<{ id: string; label: string; clearHref: string }> {
  const legalEntityId = typeof search.legalEntityId === "string" ? search.legalEntityId : "";
  if (!legalEntityId) return [];
  return [
    {
      id: "legalEntityId",
      label: `Seller: ${sellerName ?? sellerFallback(legalEntityId)}`,
      clearHref: payoutsListHref(search, { legalEntityId: null }),
    },
  ];
}

export type SignedPounds = { ok: true; pence: number; amount: string } | { ok: false };

/**
 * A signed amount typed in pounds ("-25", "£40.50", "−25.00") as whole pence and as the API's
 * decimal string. Zero is not an adjustment, and more than two decimals is refused, not rounded.
 */
export function parseSignedPounds(input: string): SignedPounds {
  const text = input.trim().replace(/^−/, "-");
  const negative = text.startsWith("-");
  const parsed = parsePoundsToPence(negative ? text.slice(1).trim() : text);
  if (!parsed.ok || parsed.pence === 0) return { ok: false };
  const pence = negative ? -parsed.pence : parsed.pence;
  const abs = Math.abs(pence);
  const amount = `${negative ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return { ok: true, pence, amount };
}

/** "1–50 of 312 payouts". */
export function payoutsRangeSummary(offset: number, shown: number, total: number): string {
  const count = new Intl.NumberFormat("en-GB");
  const noun = total === 1 ? "payout" : "payouts";
  return `${count.format(offset + 1)}–${count.format(offset + shown)} of ${count.format(total)} ${noun}`;
}
