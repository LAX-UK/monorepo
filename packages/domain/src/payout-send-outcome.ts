import { poundsLabel } from "./payout-amounts.js";

/**
 * Where a payout stands once a send has gone through every transfer it can.
 *
 * Public API:
 * - `settleSendOutcome(input)`: from the payout's Stripe transfers (the latest attempt of each
 *   line, and of the extra-payments transfer), the status the payout takes and the words staff read.
 *
 * The rules, in order:
 * 1. a transfer still being created, or whose outcome Stripe has not confirmed, keeps the payout
 *    `sending`: nothing is decided until Stripe says;
 * 2. a transfer Stripe refused, a sale left unsent (a plan that no longer works, or money still
 *    owed to a sent line), or no transfer at all makes it `failed`, with how much was sent;
 * 3. otherwise every transfer was created and the payout is `in_transit`.
 *
 * Pure: the caller reads the rows and writes the status in the same transaction.
 */
export type SendTransferFact = {
  /** The sale line it pays; `null` for the extra-payments transfer. */
  lineId: string | null;
  status: "pending" | "created" | "failed" | "outcome_unknown";
  amountMinor: number;
  attempt: number;
  /** Stripe's error code when it refused the transfer. */
  failureCode?: string | null;
};

export type SendOutcomeInput = {
  /** What the payout owes, in pence. */
  netMinor: number;
  transfers: ReadonlyArray<SendTransferFact>;
  /** Sale lines (or the extra payment) the plan still wants sent but nothing was tried for. */
  unsentCount: number;
  /** Why the plan could not go on, when it could not. */
  planRefusal?: string | null;
};

export type SendOutcome = {
  status: "sending" | "in_transit" | "failed";
  sentMinor: number;
  refusedCount: number;
  /** The first Stripe error code among the refused transfers. */
  firstFailureCode: string | null;
  /** What staff read on the payout. */
  message: string;
};

/**
 * The latest attempt of each target (a sale line, or the extra-payments transfer). The one place
 * that decides which attempt of a line counts: a refused first attempt is replaced by its retry.
 */
export function latestAttemptPerTarget<T extends { lineId: string | null; attempt: number }>(
  rows: ReadonlyArray<T>,
): T[] {
  const latest = new Map<string, T>();
  for (const row of rows) {
    const key = row.lineId ?? "extra";
    const seen = latest.get(key);
    if (!seen || row.attempt > seen.attempt) latest.set(key, row);
  }
  return [...latest.values()];
}

export function settleSendOutcome(input: SendOutcomeInput): SendOutcome {
  const current = latestAttemptPerTarget(input.transfers);
  const sentMinor = current
    .filter((transfer) => transfer.status === "created")
    .reduce((sum, transfer) => sum + transfer.amountMinor, 0);
  const refused = current.filter((transfer) => transfer.status === "failed");
  const firstFailureCode = refused.find((transfer) => transfer.failureCode)?.failureCode ?? null;
  const base = { sentMinor, refusedCount: refused.length, firstFailureCode };
  if (
    current.some(
      (transfer) => transfer.status === "pending" || transfer.status === "outcome_unknown",
    )
  ) {
    return { ...base, status: "sending", message: "Transfers are being sent." };
  }
  const sentOf = `${poundsLabel(sentMinor)} of ${poundsLabel(input.netMinor)} sent`;
  if (input.planRefusal) {
    return { ...base, status: "failed", message: `${sentOf}. ${input.planRefusal}` };
  }
  if (refused.length > 0 || input.unsentCount > 0) {
    const parts = [sentOf];
    if (refused.length > 0) {
      parts.push(`${refused.length} ${refused.length === 1 ? "transfer" : "transfers"} refused`);
    }
    if (input.unsentCount > 0) {
      parts.push(`${input.unsentCount} not sent`);
    }
    return { ...base, status: "failed", message: parts.join(" · ") };
  }
  if (sentMinor > input.netMinor) {
    // More went out than the payout now owes: paying anything by hand would add to it.
    return {
      ...base,
      status: "failed",
      message: `${poundsLabel(sentMinor)} was sent, which is more than the ${poundsLabel(input.netMinor)} this payout now owes. Check the payout in Stripe before doing anything else.`,
    };
  }
  if (sentMinor !== input.netMinor) {
    return {
      ...base,
      status: "failed",
      message: `${sentOf}. The rest is still owed: pay it by hand or send it again.`,
    };
  }
  return { ...base, status: "in_transit", message: `${poundsLabel(sentMinor)} sent` };
}
