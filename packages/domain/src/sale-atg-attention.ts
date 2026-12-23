import type { SaleStaffStateFacts, StaffSaleState } from "./sale-staff-state.js";

/** ATG's dates count as different from LAX's only past this, so a format or rounding never does. */
export const ATG_DATES_TOLERANCE_MS = 60_000;

/** Work on sales that run on ATG which staff have to look at, in the order the list names it. */
export const ATG_ATTENTION_KINDS = [
  "ready_to_close",
  "not_confirmed",
  "changed_on_atg",
  "no_lots_sent",
] as const;

export type AtgAttentionKind = (typeof ATG_ATTENTION_KINDS)[number];

/** The sales waiting on each kind, so one links to its page and several to a list of exactly them. */
export type AtgAttention = Record<AtgAttentionKind, { count: number; saleIds: string[] }>;

function differs(lax: string | Date | null | undefined, atg: string | Date | null | undefined) {
  // Not read yet, or nothing to compare against: never a difference.
  if (lax == null || atg == null) return false;
  const gap = Math.abs(new Date(lax).getTime() - new Date(atg).getTime());
  return gap > ATG_DATES_TOLERANCE_MS;
}

/**
 * ATG holds different dates from the sale's own. Compared as instants, only while the auction is
 * published: a closed auction's dates no longer matter. The start is always compared; the end only
 * while the sale is upcoming or live, because ATG moves the end as lots extend and close, which is
 * not a difference. Display only; LAX never writes these dates to ATG.
 */
export function atgDatesDiffer(facts: SaleStaffStateFacts, state: StaffSaleState): boolean {
  if (facts.sellingPlatform !== "atg" || facts.atgRemoteStatus !== "published") return false;
  const endComparable = state.phase === "upcoming" || state.phase === "live";
  return (
    differs(facts.startTime, facts.atgRemoteStartsAt) ||
    (endComparable && differs(facts.endTime, facts.atgRemoteEndsAt))
  );
}

/**
 * Which attention items a sale raises, from the state staff see. Only a sale ATG owns raises any.
 * "Ready to close" and "changed on ATG" can both apply to one sale: each names a different thing
 * to do. Not confirmed and changed on ATG never both apply, since the overlay is one or the other.
 */
export function atgAttentionKindsOf(
  state: StaffSaleState,
  facts: SaleStaffStateFacts,
): AtgAttentionKind[] {
  if (state.runsOn !== "atg") return [];
  const kinds: AtgAttentionKind[] = [];
  if (state.phase === "bidding_closed" && facts.atgRemoteStatus === "published") {
    kinds.push("ready_to_close");
  }
  if (state.overlay === "changed_on_atg") kinds.push("changed_on_atg");
  if (state.overlay === "not_confirmed") kinds.push("not_confirmed");
  if (state.noLotsOnAtg) kinds.push("no_lots_sent");
  return kinds;
}

/** Counts the attention items over sales that are already read. */
export function tallyAtgAttention(
  sales: Iterable<{ saleId: string; state: StaffSaleState; facts: SaleStaffStateFacts }>,
): AtgAttention {
  const tally: AtgAttention = {
    ready_to_close: { count: 0, saleIds: [] },
    not_confirmed: { count: 0, saleIds: [] },
    changed_on_atg: { count: 0, saleIds: [] },
    no_lots_sent: { count: 0, saleIds: [] },
  };
  for (const { saleId, state, facts } of sales) {
    for (const kind of atgAttentionKindsOf(state, facts)) {
      const entry = tally[kind];
      entry.count += 1;
      entry.saleIds.push(saleId);
    }
  }
  return tally;
}
