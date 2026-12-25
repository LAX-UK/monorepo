import { parseStaffPageSize } from "@auction/staff-ui";
import {
  type AccountingHref,
  type AccountingPartFundedRow,
  type AccountingSearch,
  type AccountingStaffRow,
  type AccountingUnattributedRow,
  accountingRangeSummary,
  activeAccountingTab,
  activeReference,
  toAccountingStaffRows,
  toPartFundedRows,
  toUnattributedRows,
} from "@auction/staff-ui/finance";
import type { AccountingLastSent, AccountingQueuePage, AccountingQueueTab } from "@auction/types";

export const ACCOUNTING_PATH = "/accounting";

const EMPTY_COUNTS: Record<AccountingQueueTab, number> = {
  needs_person: 0,
  failed: 0,
  waiting: 0,
  issued: 0,
};

/** Shown in place of the rows; the raw HTTP failure stays in the server logs. */
export const ACCOUNTING_LOAD_ERROR =
  "We could not reach the accounting service. Try again in a moment.";
/** Shown under the search box when what was typed is not a LAX reference. */
export const ACCOUNTING_BAD_REFERENCE = "Enter a lax reference, e.g. LAX-SHOP-INV-….";

/** The same rule as the API's reference check: trimmed, `LAX-` and letters, digits and dashes. */
const REFERENCE = /^LAX-[A-Za-z0-9-]+$/;

export function isLaxReference(value: string): boolean {
  return value.length >= 5 && value.length <= 128 && REFERENCE.test(value);
}

function first(value: string | string[] | undefined): string | undefined {
  const one = Array.isArray(value) ? value[0] : value;
  return one === "" ? undefined : one;
}

function plainSearch(search: AccountingSearch): Record<string, string> {
  return Object.fromEntries(
    Object.entries(search).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

/** A link to the page with some of its URL state changed; paging restarts unless it is changed. */
export const accountingHref: AccountingHref = (search, patch) => {
  const merged: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...search })) {
    const one = Array.isArray(value) ? value[0] : value;
    if (one) merged[key] = one;
  }
  const changes = { ...("offset" in patch ? {} : { offset: null }), ...patch };
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    if (value === null || value === "") delete merged[key];
    else merged[key] = String(value);
  }
  const query = new URLSearchParams(merged).toString();
  return query ? `${ACCOUNTING_PATH}?${query}` : ACCOUNTING_PATH;
};

/** What the page asks the API for, from the URL. A malformed reference never reaches it. */
export function accountingRequest(search: AccountingSearch) {
  const plain = plainSearch(search);
  const offsetValue = Number.parseInt(first(search.offset) ?? "", 10);
  const typedReference = activeReference(plain);
  return {
    search: plain,
    tab: activeAccountingTab(plain),
    limit: parseStaffPageSize(first(search.limit)),
    offset: Number.isFinite(offsetValue) ? Math.min(50_000, Math.max(0, offsetValue)) : 0,
    typedReference,
    referenceError: typedReference !== "" && !isLaxReference(typedReference),
  };
}

/** The query string the shop-api route takes. */
export function accountingApiPath(input: {
  tab: AccountingQueueTab;
  reference: string | null;
  limit: number;
  offset: number;
}): string {
  const params = new URLSearchParams({
    tab: input.tab,
    limit: String(input.limit),
    offset: String(input.offset),
  });
  if (input.reference) params.set("reference", input.reference);
  return `finance/accounting?${params.toString()}`;
}

export type AccountingPageModel = {
  search: Record<string, string>;
  tab: AccountingQueueTab;
  pageSize: number;
  filtered: boolean;
  rows: AccountingStaffRow[];
  counts: Record<AccountingQueueTab, number>;
  issuedToday: number;
  lastSent: AccountingLastSent | null;
  reference: string;
  referenceError: string | null;
  canAct: boolean;
  rehearsal: boolean;
  unreadable: number;
  partFunded: AccountingPartFundedRow[];
  unattributed: AccountingUnattributedRow[];
  loadError: string | null;
  pagination: { summary: string; prevHref: string | null; nextHref: string | null } | null;
};

/** The page's model from the request and what the API answered (null when it could not). */
export function toAccountingPageModel(
  request: ReturnType<typeof accountingRequest>,
  page: AccountingQueuePage | null,
): AccountingPageModel {
  const base = {
    search: request.search,
    tab: request.tab,
    pageSize: request.limit,
    reference: request.typedReference,
    referenceError: request.referenceError ? ACCOUNTING_BAD_REFERENCE : null,
    filtered: request.typedReference !== "",
  };
  const empty = {
    ...base,
    rows: [],
    counts: EMPTY_COUNTS,
    issuedToday: 0,
    lastSent: null,
    canAct: false,
    rehearsal: false,
    unreadable: 0,
    partFunded: [],
    unattributed: [],
    pagination: null,
  };
  if (request.referenceError) return { ...empty, loadError: null };
  if (!page) return { ...empty, loadError: ACCOUNTING_LOAD_ERROR };
  const rows = toAccountingStaffRows(page.rows);
  const total = Math.max(page.total, request.offset + rows.length);
  const shownTo = request.offset + rows.length;
  return {
    ...base,
    rows,
    counts: page.counts,
    issuedToday: page.issuedToday,
    lastSent: page.lastSent,
    canAct: page.canAct,
    rehearsal: rows.some((row) => row.rehearsal),
    unreadable: page.unreadable,
    partFunded: toPartFundedRows(page.partFundedTransfers),
    unattributed: toUnattributedRows(page.unattributedRefunds ?? []),
    loadError: null,
    pagination:
      rows.length > 0
        ? {
            summary: accountingRangeSummary(request.offset, rows.length, total),
            prevHref:
              request.offset > 0
                ? accountingHref(request.search, {
                    offset: Math.max(0, request.offset - request.limit),
                  })
                : null,
            nextHref: shownTo < total ? accountingHref(request.search, { offset: shownTo }) : null,
          }
        : null,
  };
}
