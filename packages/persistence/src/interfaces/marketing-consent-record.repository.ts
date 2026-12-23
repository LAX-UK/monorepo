export const MARKETING_CONSENT_ACTION_KINDS = [
  "payment",
  "payment_group",
  "private_sale_payment",
  "kyc_session",
] as const;
export type MarketingConsentActionKind = (typeof MARKETING_CONSENT_ACTION_KINDS)[number];

export const MARKETING_CONSENT_REVOKED_REASONS = [
  "denied_on_restart",
  "withdrawn",
  "erased",
] as const;
export type MarketingConsentRevokedReason = (typeof MARKETING_CONSENT_REVOKED_REASONS)[number];

/** The action a choice was made for: one payment, payment group, private sale payment or identity check. */
export type MarketingConsentAction = {
  kind: MarketingConsentActionKind;
  id: string;
};

/** What the browser that started the action said, as the API read it from the request. */
export type NewMarketingConsentRecord = {
  subjectId: string;
  action: MarketingConsentAction;
  /** The consent cookie's version. */
  consentVersion: number;
  /** When the person chose (the cookie's timestamp). */
  consentChosenAt: Date;
  marketingOffered: boolean;
  fbp: string | null;
  fbc: string | null;
};

export type MarketingConsentRecord = NewMarketingConsentRecord & {
  id: string;
  /** Server time the record was written; the age limit and the retention purge count from here. */
  capturedAt: Date;
  revokedAt: Date | null;
  revokedReason: MarketingConsentRevokedReason | null;
  /** Set when a conversion was staged from the record. */
  usedAt: Date | null;
};

/**
 * The marketing choice a person made when they started an action, kept until the action finishes
 * or the retention purge removes it. One record per action.
 */
export interface IMarketingConsentRecordRepository {
  /**
   * Records the choice for the action. Starting the same action again replaces the earlier record
   * (the latest start wins): the choice, the identifiers and the time are overwritten and the
   * revoked marks are cleared; the used mark is kept. A record revoked as "withdrawn" stays revoked
   * unless the new choice (consentChosenAt) is newer than the withdrawal; then the existing record
   * is returned unchanged. Safe to repeat and to run concurrently.
   */
  upsert(record: NewMarketingConsentRecord): Promise<MarketingConsentRecord>;
  /** The action's record, revoked or not, or null when there is none. */
  findByAction(action: MarketingConsentAction): Promise<MarketingConsentRecord | null>;
  /**
   * Like {@link findByAction}, and locks the record's row until the surrounding transaction ends.
   * A revoke of that record waits for the transaction, and reading again after the lock sees the
   * revoke if it came first. Without a transaction the lock ends with the statement.
   */
  findByActionForUpdate(action: MarketingConsentAction): Promise<MarketingConsentRecord | null>;
  /**
   * Revokes the person's open records whose choice was made before `chosenBefore`, and stamps the
   * revocation with that time (not the wall clock), so a choice made after it is still accepted.
   * Returns how many were revoked. Safe to repeat: a second call finds nothing open.
   */
  revokeAllFor(
    subjectId: string,
    reason: MarketingConsentRevokedReason,
    chosenBefore: Date,
  ): Promise<number>;
  /** Revokes the action's record if it is open. Returns whether one was revoked. */
  revokeForAction(
    action: MarketingConsentAction,
    reason: MarketingConsentRevokedReason,
  ): Promise<boolean>;
  /**
   * Marks the record as used when a conversion was staged from it. Only an open record that has
   * not been used yet is marked. Returns whether this call marked it.
   */
  markUsed(action: MarketingConsentAction): Promise<boolean>;
}
