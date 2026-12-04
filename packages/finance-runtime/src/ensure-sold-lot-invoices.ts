import type { EnsureLotInvoiceResult } from "./lot-invoice-initiation.service.js";
import { lotInvoiceFollowUp } from "./lot-invoice-outcome.js";

export const ENSURE_INVOICES_PAGE_SIZE = 50;
/** Pages walked in one run: a lot that cannot be invoiced yet never hides the ones behind it. */
export const ENSURE_INVOICES_MAX_PAGES = 10;

export interface ISoldLotsMissingInvoice {
  /** Oldest first, after the lot named by `afterLotId` when given. */
  listSoldLotsMissingPayment(limit: number, afterLotId?: string): Promise<string[]>;
}

export interface ILotInvoiceEnsurer {
  ensureForLot(lotId: string): Promise<EnsureLotInvoiceResult>;
}

/** Told when a run stops with sold lots still waiting, so a long backlog is seen, not silent. */
export interface IEnsureInvoicesObserver {
  backlogTruncated(info: { pages: number; processed: number }): void;
}

export type EnsureSoldLotInvoicesResult = {
  processed: number;
  created: number;
  failed: number;
  /** Lots still without an invoice because a person must fix their data. */
  needsStaff: number;
  results: EnsureLotInvoiceResult[];
};

/**
 * Raises the invoice of every sold lot that has none. Walks the backlog page by page, oldest
 * first, so a lot that cannot be invoiced yet stays where it is and the lots after it still get
 * their turn.
 */
export async function ensureSoldLotInvoices(
  deps: {
    lots: ISoldLotsMissingInvoice;
    invoices: ILotInvoiceEnsurer;
    observer?: IEnsureInvoicesObserver;
  },
  options: { pageSize?: number; maxPages?: number } = {},
): Promise<EnsureSoldLotInvoicesResult> {
  const pageSize = options.pageSize ?? ENSURE_INVOICES_PAGE_SIZE;
  const maxPages = options.maxPages ?? ENSURE_INVOICES_MAX_PAGES;
  const results: EnsureLotInvoiceResult[] = [];
  let failed = 0;
  let cursor: string | undefined;
  let truncated = false;

  for (let page = 0; page < maxPages; page += 1) {
    const lotIds = await deps.lots.listSoldLotsMissingPayment(pageSize, cursor);
    if (lotIds.length === 0) break;
    const settled = await Promise.allSettled(lotIds.map((id) => deps.invoices.ensureForLot(id)));
    settled.forEach((outcome, index) => {
      if (outcome.status === "fulfilled") {
        results.push(outcome.value);
        return;
      }
      failed += 1;
      results.push({
        created: false,
        lotId: lotIds[index] as string,
        error: outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason),
      });
    });
    cursor = lotIds[lotIds.length - 1];
    if (lotIds.length < pageSize) break;
    truncated = page === maxPages - 1;
  }
  if (truncated) deps.observer?.backlogTruncated({ pages: maxPages, processed: results.length });

  return {
    processed: results.length,
    created: results.filter((r) => r.created).length,
    failed,
    needsStaff: results.filter(
      (r) => !r.created && r.reason !== undefined && lotInvoiceFollowUp(r.reason) === "staff",
    ).length,
    results,
  };
}
