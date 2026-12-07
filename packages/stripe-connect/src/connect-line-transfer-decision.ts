import {
  type ConnectTransferListClient,
  type ExistingTransferLike,
  destinationId,
  isFullyReversed,
  listAllTransfers,
} from "./connect-transfer-decision.js";

/**
 * What to do about one line's transfer (or the payout's extra-payments transfer) before creating
 * it. Stripe forgets idempotency keys after 24 hours, so a send looks at what Stripe already holds
 * in the payout's transfer group first. A transfer belongs to the line when it carries the line's
 * ID in its metadata (or, for the extra transfer, the extra marker).
 *
 * - `adopt`: exactly one transfer for this line, to the right account, in the right currency, for
 *   the amount expected. Use it; create nothing.
 * - `create`: none exists. Safe to create.
 * - `block`: anything else. Never create; a person looks.
 */
export type LineTransferDecisionInput = {
  transferGroup: string;
  payoutId: string;
  destinationAccountId: string;
  amountMinor: number;
  currency: string;
  /** The sale line this transfer pays; `null` for the extra-payments transfer. */
  lineId: string | null;
};

export type LineTransferBlockReason =
  | "multiple_transfers"
  | "amount_mismatch"
  | "destination_mismatch"
  | "currency_mismatch"
  | "payout_mismatch"
  | "fully_reversed"
  | "transfer_listing_incomplete";

export type LineTransferDecision =
  | { kind: "adopt"; transfer: { id: string; disbursementId: string | null } }
  | { kind: "create" }
  | { kind: "block"; reason: LineTransferBlockReason; transferIds: string[] };

function belongsToLine(transfer: ExistingTransferLike, lineId: string | null): boolean {
  const meta = transfer.metadata ?? {};
  return lineId === null ? meta.transferKind === "extra" : meta.lineId === lineId;
}

export async function decideLineTransfer(
  client: ConnectTransferListClient,
  input: LineTransferDecisionInput,
): Promise<LineTransferDecision> {
  const listed = await listAllTransfers(client, { transfer_group: input.transferGroup });
  const mine = listed.transfers.filter((transfer) => belongsToLine(transfer, input.lineId));
  const ids = mine.map((transfer) => transfer.id);
  const block = (reason: LineTransferBlockReason): LineTransferDecision => ({
    kind: "block",
    reason,
    transferIds: ids,
  });
  if (!listed.complete) return block("transfer_listing_incomplete");
  const [only] = mine;
  if (!only) return { kind: "create" };
  if (mine.length > 1) return block("multiple_transfers");
  if (only.metadata?.payoutId !== undefined && only.metadata.payoutId !== input.payoutId) {
    return block("payout_mismatch");
  }
  if (isFullyReversed(only)) return block("fully_reversed");
  if (destinationId(only.destination) !== input.destinationAccountId) {
    return block("destination_mismatch");
  }
  if (only.currency?.toLowerCase() !== input.currency.toLowerCase()) {
    return block("currency_mismatch");
  }
  if (only.amount !== input.amountMinor) return block("amount_mismatch");
  return {
    kind: "adopt",
    transfer: { id: only.id, disbursementId: only.metadata?.disbursementId ?? null },
  };
}

/** The text stored on a line whose transfer cannot be adopted, so staff see why. */
export function lineTransferBlockMessage(
  decision: Extract<LineTransferDecision, { kind: "block" }>,
): string {
  const ids = decision.transferIds.length > 0 ? ` (${decision.transferIds.join(", ")})` : "";
  return `transfer_blocked: ${decision.reason}${ids}`;
}
