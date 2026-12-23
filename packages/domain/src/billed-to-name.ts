/**
 * The name an invoice is addressed to: the buying account's legal name, else its display name.
 * One rule for the invoice PDF and the bill-to every other invoice document carries, so the same
 * invoice never reads differently in two places.
 */
export function billedToName(account: {
  legalName?: string | null;
  displayName: string;
}): string {
  return account.legalName?.trim() || account.displayName.trim() || "—";
}
