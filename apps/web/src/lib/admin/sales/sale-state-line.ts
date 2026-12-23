import { staffSalePhaseLabel } from "@/lib/admin/staff-kit-status";
import {
  type SaleStaffStateFacts,
  type StaffSalePhase,
  type StaffSaleState,
  atgDatesDiffer,
  saleStaffState,
} from "@auction/domain";
import { formatStaffDateTime, formatStaffNumber } from "@auction/staff-ui";
import { ATG_RUNS_ON_HINT, type AtgAuctionType, type AtgDistribution } from "@auction/types";

export type SaleSegmentTone = "default" | "muted" | "warning" | "danger";

export type SaleSegment = {
  text: string;
  tone: SaleSegmentTone;
  /** Left out from `lg` up, where the Lots column already says it. */
  hideAtLg?: boolean;
  /** What the segment means, as a tooltip and for screen readers. */
  hint?: string;
};

/** The line under a sale's title: its facts, then what is worth knowing about its state. */
export type SaleStateLine = {
  facts: SaleSegment[];
  notes: SaleSegment[];
};

export type SaleStateLineInput = {
  state: StaffSaleState;
  facts: SaleStaffStateFacts;
  now: Date;
  /** "Online", "Onsite" or "Hybrid". */
  delivery: string;
  /** LAX lots of the sale; the count ATG holds comes from the facts. */
  lotCount: number;
  department?: string | undefined;
  /** A private test auction says so, since nobody outside can see it. */
  distribution?: AtgDistribution | undefined;
};

/** "1 lot", "12 lots", "No lots yet". */
export function lotCountLabel(lots: number): string {
  if (lots === 0) return "No lots yet";
  return `${formatStaffNumber(lots)} ${lots === 1 ? "lot" : "lots"}`;
}

const fact = (text: string): SaleSegment => ({ text, tone: "default" });
const note = (text: string, tone: SaleSegmentTone = "muted"): SaleSegment => ({ text, tone });

/** Where a linked draft stands on ATG: what leads the line, and the note after it. */
const ATG_STEP_LINE: Record<
  NonNullable<StaffSaleState["atgStep"]>,
  { lead: SaleSegment; note?: SaleSegment }
> = {
  not_sent: { lead: fact("Not sent to ATG yet") },
  send_failed: { lead: { text: "Sending to ATG failed", tone: "danger" } },
  awaiting_approval: { lead: fact("Draft on ATG"), note: note("waiting for ATG approval") },
  approved: { lead: fact("Approved on ATG"), note: note("not published") },
  closed_unsold: {
    lead: fact("ATG auction ended, nothing sold"),
    note: note("can be sold on lax bid"),
  },
};

/** A moment in the house date style, or null when there is none. */
export function atMoment(moment: Date | string | null | undefined, now: Date): string | null {
  return moment == null ? null : formatStaffDateTime(moment, now);
}

/** When LAX last heard from ATG about the sale: the later of the publish and the last poll. */
export function lastCheckedAt(facts: SaleStaffStateFacts): Date | null {
  const times = [facts.atgPublishedAt, facts.atgLastPolledAt]
    .flatMap((value) => (value == null ? [] : [new Date(value).getTime()]))
    .filter((time) => !Number.isNaN(time));
  return times.length === 0 ? null : new Date(Math.max(...times));
}

function atgNotes(input: SaleStateLineInput): SaleSegment[] {
  const { state, facts, now } = input;
  const notes: SaleSegment[] = [];
  if (state.overlay === "changed_on_atg") {
    const missing = facts.atgRemoteMissingAt != null;
    const checked = atMoment(facts.atgRemoteCheckedAt ?? lastCheckedAt(facts), now);
    notes.push(
      note(
        `${missing ? "Not found" : "Not published"} on ATG${checked ? ` · last checked ${checked}` : ""}`,
        "warning",
      ),
    );
  } else if (state.overlay === "not_confirmed") {
    const checkedAt = lastCheckedAt(facts);
    const checked = atMoment(checkedAt, now);
    // The word is the phase at the moment of that check, not today's.
    const phase = staffSalePhaseLabel(
      checkedAt ? saleStaffState(facts, checkedAt).phase : state.phase,
    );
    notes.push(
      note(checked ? `${phase} when last checked ${checked}` : `${phase} when last checked`),
    );
  } else if (state.freshness === "late") {
    const checked = atMoment(lastCheckedAt(facts), now);
    if (checked) notes.push(note(`Last checked ${checked}`, "warning"));
  }
  if (state.noLotsOnAtg || (state.phase === "bidding_closed" && facts.atgLotCount === 0)) {
    notes.push(note("no lots sent"));
  } else if (state.phase === "bidding_closed") {
    notes.push(note("close it on ATG"));
  }
  if (atgDatesDiffer(facts, state)) notes.push(note("ATG dates differ", "warning"));
  if (state.phase === "ended") notes.push(note("settle by hand"));
  else if (state.freshness === "sync_off") notes.push(note("ATG sync is off here"));
  if (facts.atgHasSyncError) notes.push(note("ATG sync error", "danger"));
  return notes;
}

/** What ATG says of the lots, once there are lots: counts that change with the phase. */
function atgLotsFact(state: StaffSaleState, facts: SaleStaffStateFacts): SaleSegment | null {
  const total = facts.atgLotCount ?? 0;
  if (total === 0) return null;
  if (state.phase === "closing") {
    return fact(
      `${formatStaffNumber(facts.atgEndedLotCount ?? 0)} of ${formatStaffNumber(total)} lots ended`,
    );
  }
  if (state.phase === "ended") {
    return fact(
      `${formatStaffNumber(facts.atgSoldLotCount ?? 0)} of ${formatStaffNumber(total)} sold`,
    );
  }
  return { ...fact(lotCountLabel(total)), hideAtLg: true };
}

export function saleStateLine(input: SaleStateLineInput): SaleStateLine {
  const { state, facts, delivery, department } = input;
  const lead: SaleSegment[] = department ? [fact(department)] : [];
  if (state.runsOn === "atg") {
    const suffix = input.distribution === "private_test" ? ", private test" : "";
    const lots = atgLotsFact(state, facts);
    return {
      facts: [
        ...lead,
        { ...fact(`On ATG${suffix}`), hint: ATG_RUNS_ON_HINT },
        ...(lots ? [lots] : []),
      ],
      notes: atgNotes(input),
    };
  }
  const lots: SaleSegment = { ...fact(lotCountLabel(input.lotCount)), hideAtLg: true };
  if (state.atgStep) {
    const step = ATG_STEP_LINE[state.atgStep];
    return { facts: [...lead, step.lead], notes: step.note ? [step.note] : [] };
  }
  const notes = state.phase === "live" && facts.roomPaused ? [note("Room paused")] : [];
  return { facts: [...lead, fact(delivery), lots], notes };
}

export type SaleWhen = {
  /** The phone line's lead: "Starts", "First lot ended". */
  phoneLabel: string;
  /** The instant it names, for the date. */
  phoneAt: string;
  /** Second line of the Ends cell for a timed ATG auction; null elsewhere. */
  endsNote: string | null;
};

const STARTS_PHASES: ReadonlySet<StaffSalePhase> = new Set(["draft", "upcoming"]);

/**
 * Which moment a row names and what to call it. A timed ATG auction is sent with its first lot's
 * end as the sale's end, so it says "First lot ends" until then, and "First lot ended" while lots
 * are still closing; only an ended sale says "Ended". Every other sale says "Starts" before it
 * opens, "Ends" while it runs, "Ended" after, and "Planned for" when it was cancelled.
 */
export function saleWhen(input: {
  state: Pick<StaffSaleState, "phase" | "runsOn">;
  atgAuctionType: AtgAuctionType | null;
  startsAt: string;
  endsAt: string | null;
  now: Date;
}): SaleWhen {
  const { phase, runsOn } = input.state;
  const endsAt = input.endsAt ?? input.startsAt;
  if (phase === "cancelled") {
    return { phoneLabel: "Planned for", phoneAt: input.startsAt, endsNote: null };
  }
  const timedAtg = runsOn === "atg" && input.atgAuctionType === "Timed";
  if (timedAtg) {
    const passed = new Date(endsAt).getTime() <= input.now.getTime();
    const label = passed ? "First lot ended" : "First lot ends";
    // The Ends cell keeps naming the first lot; only an ended sale's phone line says "Ended".
    return { phoneLabel: phase === "ended" ? "Ended" : label, phoneAt: endsAt, endsNote: label };
  }
  if (STARTS_PHASES.has(phase)) {
    return { phoneLabel: "Starts", phoneAt: input.startsAt, endsNote: null };
  }
  return { phoneLabel: phase === "ended" ? "Ended" : "Ends", phoneAt: endsAt, endsNote: null };
}
