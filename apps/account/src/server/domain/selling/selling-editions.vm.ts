import { formatDate } from "@/lib/format-date";
import type { PortalSaleAuthority, PortalSaleAuthorityRequest } from "@auction/shop-contracts";
import type { StatusBadgeShape } from "@auction/ui/lax/status-badge";
import {
  type AccountStatusTone,
  REQUEST_OUTCOME_STATUSES,
  presentRequestOutcome,
} from "./selling-status-maps";

/**
 * A seller can ask for 0 up to the prints they hold in the run that are not sold or reserved.
 * Older Shop responses do not say how many they hold; for those the old limit of 10 applies.
 */
export const MIN_AVAILABLE_TO_SELL = 0;
const LIMIT_WITHOUT_OWNED_COUNT = 10;

/** The most editions of this artwork the seller can have available to sell. */
export function maxAvailableToSell(
  row: Pick<PortalSaleAuthority, "ownedCount" | "committedCount">,
): number {
  if (row.ownedCount === undefined) return LIMIT_WITHOUT_OWNED_COUNT;
  return Math.max(MIN_AVAILABLE_TO_SELL, row.ownedCount - Math.max(0, row.committedCount));
}
/** The longest note the request dialog accepts. */
export const SALE_REQUEST_NOTE_MAX = 500;

/**
 * Shop's counts for one artwork, in the words a seller uses. Shop counts the editions listed for
 * sale and not yet taken (`authorisedCount`) apart from the ones sold or reserved
 * (`committedCount`), so what lax approved is the two together and what can sell now is the
 * listed ones: approved minus sold or reserved.
 */
export function editionCounts(
  row: Pick<PortalSaleAuthority, "authorisedCount" | "committedCount">,
) {
  const availableNow = Math.max(0, row.authorisedCount);
  const soldOrReserved = Math.max(0, row.committedCount);
  return { approved: availableNow + soldOrReserved, soldOrReserved, availableNow };
}

/** "3 more", "2 fewer" or "no change", against what is available now. */
export function describeChange(requested: number, availableNow: number): string {
  const delta = requested - availableNow;
  if (delta > 0) return `${delta} more`;
  if (delta < 0) return `${-delta} fewer`;
  return "no change";
}

export type PendingRequestVm = {
  requestId: string;
  /** "Request pending: 3 more · sent 12 Oct 2026". */
  summary: string;
  note: string | null;
};

export type EditionRowVm = {
  artworkId: string;
  title: string;
  approved: number;
  soldOrReserved: number;
  availableNow: number;
  lastApprovedOn: string | null;
  /**
   * The small line under the title: when lax last approved, or "Not approved yet" only when
   * nothing is approved. Null when editions are approved but Shop gave no date, so the row never
   * contradicts its own count.
   */
  approvalLine: string | null;
  /**
   * What tells two rows with the same title apart, from data on the row: "You hold 24 editions".
   * Null unless the title repeats, and unless Shop says how many the seller holds.
   */
  editionLine: string | null;
  pending: PendingRequestVm | null;
  /**
   * Opens the request dialog; absent while a request is pending, because Shop takes one at a
   * time, and when the seller holds no print that could be offered.
   */
  action: { label: "Request more" | "Change"; current: number; max: number } | null;
};

export type RequestHistoryVm = {
  requestId: string;
  title: string;
  /** "Approved", "Declined" or "Withdrawn", from the request outcome map. */
  outcome: string;
  tone: AccountStatusTone;
  shape?: StatusBadgeShape;
  /** "Asked for 5 available · sent 12 Oct 2026 · answered 14 Oct 2026". */
  detail: string;
  note: string | null;
  /** Why lax declined the request, in their words; null otherwise. */
  declineReason: string | null;
};

export type EditionsPageVm = {
  rows: EditionRowVm[];
  history: RequestHistoryVm[];
  totals: {
    availableNow: number;
    soldOrReserved: number;
    artworks: number;
    /** Requests lax has not answered yet. */
    pendingRequests: number;
  };
};

function latestPendingByArtwork(requests: readonly PortalSaleAuthorityRequest[]) {
  const pending = new Map<string, PortalSaleAuthorityRequest>();
  for (const request of requests) {
    if (request.status !== "pending") continue;
    const seen = pending.get(request.artworkId);
    if (!seen || seen.createdAt < request.createdAt) pending.set(request.artworkId, request);
  }
  return pending;
}

/** The small line about approval; see `EditionRowVm.approvalLine`. */
export function approvalLine(approved: number, lastApprovedOn: string | null): string | null {
  if (approved === 0) return "Not approved yet";
  return lastApprovedOn ? `Last approved ${lastApprovedOn}` : null;
}

const titleKey = (title: string) => title.trim().toLowerCase();

function repeatedTitles(editions: readonly PortalSaleAuthority[]): Set<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { artworkTitle } of editions) {
    const key = titleKey(artworkTitle);
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
  }
  return repeated;
}

function editionLine(row: Pick<PortalSaleAuthority, "ownedCount">): string | null {
  if (row.ownedCount === undefined) return null;
  return `You hold ${row.ownedCount} ${row.ownedCount === 1 ? "edition" : "editions"}`;
}

function cleanNote(note: string | null): string | null {
  const trimmed = note?.trim();
  return trimmed ? trimmed : null;
}

/**
 * The "Editions you can sell" page: one row per artwork with its counts and either the pending
 * request or the action to make one, then the requests already answered, newest first.
 */
export function buildEditionsPage(
  editions: readonly PortalSaleAuthority[],
  requests: readonly PortalSaleAuthorityRequest[],
): EditionsPageVm {
  const pending = latestPendingByArtwork(requests);
  const repeated = repeatedTitles(editions);
  const rows = editions.map((row): EditionRowVm => {
    const counts = editionCounts(row);
    const max = maxAvailableToSell(row);
    const request = pending.get(row.artworkId);
    const lastApprovedOn = row.lastGrantAt ? formatDate(row.lastGrantAt) : null;
    return {
      artworkId: row.artworkId,
      title: row.artworkTitle,
      ...counts,
      lastApprovedOn,
      approvalLine: approvalLine(counts.approved, lastApprovedOn),
      editionLine: repeated.has(titleKey(row.artworkTitle)) ? editionLine(row) : null,
      pending: request
        ? {
            requestId: request.requestId,
            summary: `Request pending: ${describeChange(request.requestedCount, counts.availableNow)} · sent ${formatDate(request.createdAt)}`,
            note: cleanNote(request.note),
          }
        : null,
      action:
        request || (max === 0 && counts.availableNow === 0)
          ? null
          : {
              label: counts.availableNow >= max ? "Change" : "Request more",
              current: counts.availableNow,
              max,
            },
    };
  });

  const history = requests
    .filter(
      (request) =>
        request.status !== "pending" && Object.hasOwn(REQUEST_OUTCOME_STATUSES, request.status),
    )
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map((request): RequestHistoryVm => {
      const { label, tone, shape } = presentRequestOutcome(request.status);
      const parts = [
        `Asked for ${request.requestedCount} available to sell`,
        `sent ${formatDate(request.createdAt)}`,
      ];
      if (request.handledAt) {
        parts.push(
          `${request.status === "cancelled" ? "withdrawn" : "answered"} ${formatDate(request.handledAt)}`,
        );
      }
      return {
        requestId: request.requestId,
        title: request.artworkTitle,
        outcome: label,
        tone,
        ...(shape ? { shape } : {}),
        detail: parts.join(" · "),
        note: cleanNote(request.note),
        declineReason:
          request.status === "rejected" ? cleanNote(request.declineReason ?? null) : null,
      };
    });

  return {
    rows,
    history,
    totals: {
      availableNow: rows.reduce((sum, row) => sum + row.availableNow, 0),
      soldOrReserved: rows.reduce((sum, row) => sum + row.soldOrReserved, 0),
      artworks: rows.length,
      pendingRequests: rows.filter((row) => row.pending !== null).length,
    },
  };
}

export type SaleRequestDraftVm = {
  /** The dialog's title, which follows the direction of the change. */
  title: string;
  /** "3 more than now" under the stepper. */
  changeText: string;
  canSubmit: boolean;
  submitLabel: string;
};

/** What the request dialog says for a chosen number, against what is available now. */
export function describeSaleRequestDraft(
  requested: number,
  availableNow: number,
  max: number,
): SaleRequestDraftVm {
  const delta = requested - availableNow;
  const changeText =
    delta === 0 ? "The same as now" : `${Math.abs(delta)} ${delta > 0 ? "more" : "fewer"} than now`;
  return {
    title: delta < 0 ? "Sell fewer editions" : "Request more editions",
    changeText,
    canSubmit: delta !== 0 && requested >= MIN_AVAILABLE_TO_SELL && requested <= max,
    submitLabel: "Send request",
  };
}

/** Keeps a typed number inside what Shop accepts for this artwork. */
export function clampAvailableToSell(value: number, max: number): number {
  if (!Number.isFinite(value)) return MIN_AVAILABLE_TO_SELL;
  return Math.min(max, Math.max(MIN_AVAILABLE_TO_SELL, Math.round(value)));
}
