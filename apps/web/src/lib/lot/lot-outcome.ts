/**
 * What the hammer decided for an ended lot. Detail payloads carry `winnerId`; list payloads hide
 * the buyer and carry only `hasWinner`. Every view reads the outcome here so a lot is never Sold
 * in one place and Unsold in another.
 */
export type LotOutcomeSource = {
  winnerId?: string | null | undefined;
  hasWinner?: boolean | undefined;
  /** Ended, but the winner did not pay and the lot is being offered on: no result to show yet. */
  resultPending?: boolean | undefined;
};

export type LotOutcome = "sold" | "unsold" | "pending" | "unknown";

export function lotWasSold(source: LotOutcomeSource | undefined): boolean {
  if (source?.resultPending === true) return false;
  return source?.winnerId != null || source?.hasWinner === true;
}

export function lotOutcome(source: LotOutcomeSource | undefined): LotOutcome {
  if (source?.resultPending === true) return "pending";
  if (lotWasSold(source)) return "sold";
  if (source?.winnerId === null || source?.hasWinner === false) return "unsold";
  return "unknown";
}

/** An ended lot's result as card and quick look fields: `{}` when the payload does not know. */
export type LotOutcomeFields = { hasWinner?: boolean; resultPending?: true };

/**
 * The outcome as the fields a card or the quick look carries, so every view maps it the same way:
 * pending is `resultPending`, sold and unsold are `hasWinner`, and an unknown result says nothing.
 */
export function lotOutcomeFields(source: LotOutcomeSource | undefined): LotOutcomeFields {
  const outcome = lotOutcome(source);
  if (outcome === "pending") return { resultPending: true };
  if (outcome === "sold") return { hasWinner: true };
  if (outcome === "unsold") return { hasWinner: false };
  return {};
}
