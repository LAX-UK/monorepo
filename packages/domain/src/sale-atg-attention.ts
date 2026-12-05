import type { SaleStaffStateFacts, StaffSaleState } from "./sale-staff-state.js";

/** ATG's dates count as different from LAX's only past this, so a format or rounding never does. */
export const ATG_DATES_TOLERANCE_MS = 60_000;

/** Work on sales that run on ATG which staff have to look at, in the order the list names it. */
export const ATG_ATTENTION_KINDS = [
  "ready_to_close",
  "changed_on_atg",
  "not_confirmed",
  "no_lots_sent",
] as const;

export type AtgAttentionKind = (typeof ATG_ATTENTION_KINDS)[number];

/** How many sales wait on each kind; the sale itself when exactly one does, so a row can link to it. */
export type AtgAttention = Record<AtgAttentionKind, { count: number; saleId: string | null }>;

function differs(lax: string | Date | null | undefined, atg: string | Date | null | undefined) {
  // Not read yet, or nothing to compare against: never a difference.
  if (lax == null || atg == null) return false;
  const gap = Math.abs(new Date(lax).getTime() - new Date(atg).getTime());
  return gap > ATG_DATES_TOLERANCE_MS;
}

/**
 * ATG holds different dates from the sale's own. Compared as instants, only while the auction is
 * published: a closed auction's dates no longer matter. Display only; LAX never writes them to ATG.
 */
export function atgDatesDiffer(facts: SaleStaffStateFacts): boolean {
  if (facts.sellingPlatform !== "atg" || facts.atgRemoteStatus !== "published") return false;
  return (
    differs(facts.startTime, facts.atgRemoteStartsAt) ||
    differs(facts.endTime, facts.atgRemoteEndsAt)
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
  const tally = Object.fromEntries(
    ATG_ATTENTION_KINDS.map((kind) => [kind, { count: 0, saleId: null }]),
  ) as AtgAttention;
  for (const { saleId, state, facts } of sales) {
    for (const kind of atgAttentionKindsOf(state, facts)) {
      const entry = tally[kind];
      entry.count += 1;
      entry.saleId = entry.count === 1 ? saleId : null;
    }
  }
  return tally;
}
