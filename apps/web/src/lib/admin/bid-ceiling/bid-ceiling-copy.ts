import { formatCeilingMoney } from "@auction/domain";

/** The words of the bid ceiling screens (bid limits design, "UX copy › Staff settings"). */
export const CEILING_COPY = {
  label: "Bid ceiling",
  defaultLabel: "Default bid ceiling",
  reasonLabel: "Reason for change",
  reasonHint: "Shown in the audit log.",
  saveLabel: "Save ceiling",
  readOnlyHint: "The most a bid on this lot can be. Bids above the ceiling are refused.",
  readOnlyNote: "Only a sales manager or an administrator can change the ceiling.",
  reasonMissing: "Enter a reason of at least 3 characters.",
  reasonTooLong: "Keep the reason to 500 characters or fewer.",
  amountMissing: "Enter an amount in pounds.",
} as const;

/** `£100,000,000`: the amount the way staff read it, with no pence when there are none. */
export const ceilingMoney = formatCeilingMoney;

/** The hint under a lot's Bid ceiling field. `inherited` is what an empty field falls back to. */
export function lotCeilingHint(input: { inherited: string; inSale: boolean }): string {
  const source = input.inSale ? "the sale's ceiling" : "the platform default";
  return `Leave empty to use ${source} (${ceilingMoney(input.inherited)}). Bids above the ceiling are refused.`;
}

/** The hint under a sale's Bid ceiling field. */
export function saleCeilingHint(platformDefault: string): string {
  return `Applies to every lot in this sale unless a lot sets its own. Platform default: ${ceilingMoney(platformDefault)}.`;
}

/** The hint under the platform's Default bid ceiling field. */
export function defaultCeilingHint(maximum: string): string {
  return `The most any bid can be unless a sale or lot raises it. Up to ${ceilingMoney(maximum)}.`;
}
