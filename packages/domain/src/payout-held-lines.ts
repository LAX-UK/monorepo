import { lineHasLiveTransfer } from "./payout-double-pay-guard.js";
import { type FreezeFacts, type PayoutDisbursement, isFrozen } from "./payout-state-machine.js";

/**
 * Held lines: a line staff or the system moved out of a payout to wait for the seller's next one.
 *
 * Public API:
 * - `lineLocation(line)` and `isLineLocationValid(line)`: a line is either on a payout or held,
 *   never both and never neither.
 * - `payoutTotalLines(lines)`: the lines a payout's gross, fees and net are worked from (held
 *   lines are in no payout's totals).
 * - `evaluateMoveToNextPayout(facts)`: whether staff may move a line out of its payout.
 * - `evaluateMoveBack(facts)`: whether staff may move a held line back into the open payout.
 * - `automaticHoldReason(facts)`: the reason a new dispute or buyer refund holds a line.
 * - `heldLineReturn(facts)`: whether a held line rejoins by itself (dispute closed without loss,
 *   refund completed, lost dispute together with its dispute line).
 * - `holdAtSend(facts)`: a line found disputed or refunded when its transfer is about to be
 *   created is held, never sent.
 *
 * A held line keeps its pay-by date wherever it goes.
 */
export type LineLocation = { payoutId: string | null; heldFor: string | null };

export type LineLocationKind = "on_payout" | "held" | "invalid";

export function lineLocation(line: LineLocation): LineLocationKind {
  if (line.payoutId !== null && line.heldFor === null) return "on_payout";
  if (line.payoutId === null && line.heldFor !== null) return "held";
  return "invalid";
}

export function isLineLocationValid(line: LineLocation): boolean {
  return lineLocation(line) !== "invalid";
}

/** The lines that count towards a payout's totals: held lines never do. */
export function payoutTotalLines<T extends LineLocation>(lines: ReadonlyArray<T>): T[] {
  return lines.filter((line) => lineLocation(line) === "on_payout");
}

export type MoveRefusalCode =
  | "payout_frozen"
  | "transfer_created"
  | "not_held"
  | "no_open_payout"
  | "dispute_open"
  | "refund_open";

export type MoveRefusal = { code: MoveRefusalCode; message: string };
export type MoveDecision = { ok: true } | { ok: false; refusal: MoveRefusal };

const refuse = (code: MoveRefusalCode, message: string): MoveDecision => ({
  ok: false,
  refusal: { code, message },
});

export type MoveToNextFacts = {
  payout: FreezeFacts;
  lineId: string;
  lineOnThisPayout: boolean;
  disbursements: ReadonlyArray<PayoutDisbursement>;
  reason: string;
};

/**
 * Staff may move a line out of an open, unfrozen payout, with a reason, when no Stripe transfer
 * exists for it. A line with a created transfer never moves.
 */
export function evaluateMoveToNextPayout(facts: MoveToNextFacts): MoveDecision {
  if (isFrozen(facts.payout)) {
    return refuse("payout_frozen", "This payout is being paid, so its lines can't move.");
  }
  if (lineHasLiveTransfer(facts.lineId, facts.disbursements)) {
    return refuse("transfer_created", "A transfer was already created for this lot.");
  }
  return { ok: true };
}

export type MoveBackFacts = {
  line: LineLocation;
  /** The seller's open payout, or null when they have none yet. */
  openPayout: FreezeFacts | null;
  disputeOpen: boolean;
  refundOpen: boolean;
};

/** A held line moves back into the open payout while that payout is not frozen. */
export function evaluateMoveBack(facts: MoveBackFacts): MoveDecision {
  if (lineLocation(facts.line) !== "held") {
    return refuse("not_held", "This lot is not held for the next payout.");
  }
  if (facts.disputeOpen) {
    return refuse("dispute_open", "Returns by itself when the dispute closes");
  }
  if (facts.refundOpen) {
    return refuse("refund_open", "Returns by itself when the refund completes");
  }
  if (facts.openPayout === null) {
    return refuse("no_open_payout", "The seller has no open payout to move this lot into.");
  }
  if (isFrozen(facts.openPayout)) {
    return refuse("payout_frozen", "The open payout is being paid, so it takes no lines.");
  }
  return { ok: true };
}

export type HoldTriggerFacts = {
  lotLabel: string | null;
  disputeOpened: boolean;
  refundInFlight: boolean;
};

/** The reason a new dispute or buyer refund holds a line, or null when neither applies. */
export function automaticHoldReason(facts: HoldTriggerFacts): string | null {
  const lot = facts.lotLabel ?? "a lot";
  if (facts.disputeOpened) return `Dispute opened on ${lot}`;
  if (facts.refundInFlight) return `Buyer refund in progress on ${lot}`;
  return null;
}

export type HeldReturnFacts = {
  line: LineLocation;
  disputeOpen: boolean;
  disputeLost: boolean;
  refundOpen: boolean;
  /** The refund or dispute line that nets with it is ready to join with it. */
  companionLineReady: boolean;
};

export type HeldReturn =
  | { returns: false; reason: "still_held" | "dispute_open" | "refund_open" | "awaiting_companion" }
  | { returns: true; withCompanion: boolean };

/**
 * When a held line rejoins the open payout by itself: once its dispute closes without a loss, once
 * its refund completes (with its refund line), or when a lost dispute joins together with its
 * dispute line, so they net.
 */
export function heldLineReturn(facts: HeldReturnFacts): HeldReturn {
  if (lineLocation(facts.line) !== "held") return { returns: false, reason: "still_held" };
  if (facts.disputeOpen) return { returns: false, reason: "dispute_open" };
  if (facts.refundOpen) return { returns: false, reason: "refund_open" };
  if (facts.disputeLost) {
    return facts.companionLineReady
      ? { returns: true, withCompanion: true }
      : { returns: false, reason: "awaiting_companion" };
  }
  return { returns: true, withCompanion: false };
}

export type HoldAtSendFacts = HoldTriggerFacts & { lineId: string };

/** At send time, a line found disputed or refunded is held, not sent: the job names it. */
export function holdAtSend(
  facts: HoldAtSendFacts,
): { hold: false } | { hold: true; reason: string; message: string } {
  const reason = automaticHoldReason(facts);
  if (reason === null) return { hold: false };
  const lower = reason.charAt(0).toLowerCase() + reason.slice(1);
  return { hold: true, reason, message: `1 lot held: ${lower}` };
}
