import type Stripe from "stripe";

export const TRANSFER_EVENT_TYPES = new Set([
  "transfer.created",
  "transfer.updated",
  "transfer.reversed",
]);

/** A created or updated transfer is paid: transfers complete when they are created. */
export function transferStatusFromEvent(_eventType: string): "paid" {
  return "paid";
}

export function stripeFeeFromTransfer(transfer: Stripe.Transfer): string | undefined {
  const balanceTransaction = transfer.balance_transaction;
  if (!balanceTransaction || typeof balanceTransaction === "string") return undefined;
  const fee = balanceTransaction.fee;
  return typeof fee === "number" ? (fee / 100).toFixed(2) : undefined;
}
