import type {
  MarketingConsentAction,
  MarketingConsentRevokedReason,
} from "@auction/persistence/interfaces";
import type {
  MarketingConsentMeta,
  MarketingMetaClickIds,
} from "../../lib/marketing-consent-meta-header.js";

/** What the request that starts an action said about marketing consent. */
export type MarketingConsentRequest = {
  /** False when staff or an admin session sent the request; only the person's own request counts. */
  ownRequest: boolean;
  /** The marketing header was `1`. A `0` or a missing header is not granted. */
  marketingGranted: boolean;
  /** Cookie version, choice time and offered flag; present only with a grant and a clean parse. */
  meta?: MarketingConsentMeta | undefined;
  /** Meta browser cookies; present only with `meta`. */
  clickIds?: MarketingMetaClickIds | undefined;
};

export type MarketingConsentRevokeReason = Exclude<MarketingConsentRevokedReason, "erased">;

/**
 * Keeps the marketing choice a person made when they started a payment or an identity check, and
 * revokes it when they say no later.
 */
export interface IMarketingConsentRecorder {
  /**
   * Records the choice for the action, or revokes the action's record when the request does not
   * grant marketing. Never throws: a failure here must not fail the request that started the action.
   */
  record(
    action: MarketingConsentAction,
    subjectId: string,
    requestConsent: MarketingConsentRequest,
  ): Promise<void>;
  /**
   * Revokes the person's open records whose choice predates `chosenBefore` (the time of the "no"
   * that caused this), so a later "yes" made elsewhere stays in force. Returns how many were
   * revoked. Safe to repeat. Throws on a failure so the caller can retry.
   */
  revokeAllFor(
    subjectId: string,
    reason: MarketingConsentRevokeReason,
    chosenBefore: Date,
  ): Promise<number>;
}
