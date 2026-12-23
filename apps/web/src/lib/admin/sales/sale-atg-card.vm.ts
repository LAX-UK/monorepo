import { adminSaleDetailTabHref } from "@/lib/admin/catalog-route-helpers";
import { type SaleAtgActionFacts, saleAtgActionFacts } from "@/lib/admin/sales/sale-atg-actions";
import { staffSaleStateOf } from "@/lib/admin/sales/sale-staff-state-of";
import {
  atMoment,
  lastCheckedAt,
  lotCountLabel,
  saleWhen,
} from "@/lib/admin/sales/sale-state-line";
import { staffSalePhaseLabel, staffSaleStateStatus } from "@/lib/admin/staff-kit-status";
import {
  type SaleStaffRead,
  type SaleStaffStateFacts,
  type StaffSaleAtgStep,
  type StaffSaleState,
  atgDatesDiffer,
  saleStaffState,
} from "@auction/domain";
import type { StatusPresentation } from "@auction/staff-ui";
import { formatStaffNumber } from "@auction/staff-ui";
import type { AtgAuctionType, SaleStatus } from "@auction/types";

export type SaleAtgCardTone = "default" | "muted" | "warning" | "danger";

/** One fact on the card. A `href` makes it a link to the sale's ATG tab, for staff who may open it. */
export type SaleAtgCardRow = {
  id: string;
  label: string;
  value: string;
  tone: SaleAtgCardTone;
  href?: string;
};

export type SaleAtgCardModel = {
  title: string;
  /** The state staff see, as on the list and in the header. */
  status: StatusPresentation;
  rows: SaleAtgCardRow[];
  /** The sale's ATG facts for its actions; null for a draft that is linked but not on ATG yet. */
  atg: SaleAtgActionFacts | null;
  /** The sale's page on lax auctions, once staff have entered its link. */
  publicUrl: string | null;
  /** The ATG tab, for the actions and links that lead there. */
  atgTabHref: string;
};

type StoredSale = { status: SaleStatus; startTimeIso: string; endTimeIso: string | null };

const row = (
  id: string,
  label: string,
  value: string,
  tone: SaleAtgCardTone = "default",
  href?: string,
): SaleAtgCardRow => ({ id, label, value, tone, ...(href ? { href } : {}) });

/**
 * The phase at the moment of the last check, in the word the badge uses: "Live". With `withLots`
 * the lots follow ("Live, 140 lots"), for a card that does not show its lots on their own row.
 */
function lastKnownState(
  facts: SaleStaffStateFacts,
  state: StaffSaleState,
  withLots: boolean,
): string {
  const checkedAt = lastCheckedAt(facts);
  const phase = staffSalePhaseLabel(
    checkedAt ? saleStaffState(facts, checkedAt).phase : state.phase,
  );
  const lots = facts.atgLotCount ?? 0;
  return withLots && lots > 0 ? `${phase}, ${lotCountLabel(lots)}` : phase;
}

function changedWhat(facts: SaleStaffStateFacts): string {
  return facts.atgRemoteMissingAt != null
    ? "ATG no longer has this auction."
    : "ATG no longer shows this auction as published.";
}

function lastChecked(facts: SaleStaffStateFacts, now: Date): string | null {
  return atMoment(facts.atgRemoteCheckedAt ?? lastCheckedAt(facts), now);
}

/** "Sat 12 Dec, 18:00 GMT to Sun 13 Dec, 19:00 GMT", or the half that was read. */
function atgDates(facts: SaleStaffStateFacts, now: Date): string {
  const from = atMoment(facts.atgRemoteStartsAt, now);
  const to = atMoment(facts.atgRemoteEndsAt, now);
  if (from && to) return `${from} to ${to}`;
  return from ? `from ${from}` : `until ${to}`;
}

function syncRows(
  state: StaffSaleState,
  facts: SaleStaffStateFacts,
  tab: string,
): SaleAtgCardRow[] {
  if (facts.atgHasSyncError) return [row("sync", "Sync", "ATG sync error", "danger", tab)];
  if (state.freshness === "sync_off") return [row("sync", "Sync", "ATG sync is off here", "muted")];
  return [];
}

function ownedRows(
  state: StaffSaleState,
  facts: SaleStaffStateFacts,
  now: Date,
  tab: string,
  auctionType: AtgAuctionType | null,
): SaleAtgCardRow[] {
  const lots = facts.atgLotCount ?? 0;
  const checked = lastChecked(facts, now);
  if (state.overlay === "changed_on_atg") {
    return [
      row("changed", "What changed", changedWhat(facts)),
      row("last-state", "Last state", lastKnownState(facts, state, true)),
      ...(checked ? [row("checked", "Last checked", checked, "warning")] : []),
      ...syncRows(state, facts, tab),
    ];
  }
  if (state.phase === "ended") {
    const sold = `${formatStaffNumber(facts.atgSoldLotCount ?? 0)} of ${formatStaffNumber(lots)} · settle by hand`;
    return [
      row("sold", "Sold on ATG", sold),
      ...(checked ? [row("checked", "Last checked", checked)] : []),
      ...syncRows(state, facts, tab),
    ];
  }
  const when = saleWhen({
    state,
    atgAuctionType: auctionType,
    startsAt: new Date(facts.startTime).toISOString(),
    endsAt: new Date(facts.endTime).toISOString(),
    now,
  });
  const rows: SaleAtgCardRow[] = [
    lots > 0
      ? row("lots", "Lots on ATG", formatStaffNumber(lots))
      : row("lots", "Lots on ATG", "No lots sent", "warning", tab),
  ];
  if (state.phase === "closing") {
    rows.push(
      row(
        "ended",
        "Lots ended",
        `${formatStaffNumber(facts.atgEndedLotCount ?? 0)} of ${formatStaffNumber(lots)}`,
      ),
    );
  }
  rows.push(row("when", when.phoneLabel, atMoment(when.phoneAt, now) ?? ""));
  if (state.phase === "bidding_closed") {
    rows.push(row("next", "Next step", "Close it on ATG", "warning", tab));
  }
  if (state.overlay === "not_confirmed") {
    rows.push(row("last-state", "Last state", lastKnownState(facts, state, false)));
  }
  if (checked) {
    rows.push(
      row("checked", "Last checked", checked, state.freshness === "fresh" ? "default" : "warning"),
    );
  }
  rows.push(...syncRows(state, facts, tab));
  if (atgDatesDiffer(facts, state)) {
    rows.push(row("dates", "ATG dates differ", atgDates(facts, now), "warning"));
  }
  return rows;
}

const STEP_ROW: Record<StaffSaleAtgStep, { text: string; tone: SaleAtgCardTone }> = {
  not_sent: { text: "Not sent to ATG yet", tone: "default" },
  send_failed: { text: "Sending to ATG failed", tone: "danger" },
  awaiting_approval: { text: "Draft on ATG, waiting for ATG approval", tone: "default" },
  approved: { text: "Approved on ATG, not published", tone: "default" },
  closed_unsold: {
    text: "ATG auction ended, nothing sold. It can be sold on lax bid.",
    tone: "default",
  },
};

/**
 * The card at the top of a sale's Overview that says how the sale stands on ATG. A sale ATG owns
 * gets the full card, drawn from the one staff state rule; a draft that is linked to ATG but not
 * on it yet gets the step it is at, so a failed send or an ATG sync error has a place to lead to.
 * Null for any other sale.
 */
export function buildSaleAtgCard(input: {
  saleId: string;
  staff: SaleStaffRead | undefined;
  stored: StoredSale;
  publicUrl: string | null | undefined;
  now: Date;
}): SaleAtgCardModel | null {
  const { saleId, stored, now } = input;
  const { facts, state } = staffSaleStateOf(input.staff, stored, now);
  const tab = adminSaleDetailTabHref(saleId, "atg");
  const atg = saleAtgActionFacts(state, facts, input.publicUrl, now);
  if (state.runsOn === "atg" && atg) {
    return {
      title: "This sale runs on ATG",
      status: staffSaleStateStatus(state),
      rows: ownedRows(state, facts, now, tab, input.staff?.atgAuctionType ?? null),
      atg,
      publicUrl: atg.publicUrl,
      atgTabHref: tab,
    };
  }
  if (!state.atgStep) return null;
  const step = STEP_ROW[state.atgStep];
  return {
    title: "This sale is linked to ATG",
    status: staffSaleStateStatus(state),
    rows: [
      row(
        "step",
        "On ATG",
        step.text,
        step.tone,
        state.atgStep === "send_failed" ? tab : undefined,
      ),
      ...syncRows(state, facts, tab).filter((sync) => sync.tone === "danger"),
    ],
    atg: null,
    // Not published yet, so there is no page on lax auctions to open.
    publicUrl: null,
    atgTabHref: tab,
  };
}
