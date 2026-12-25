import { BID_CEILING_REASON_MAX, BID_CEILING_REASON_MIN } from "@auction/domain";
import { CEILING_COPY } from "./bid-ceiling-copy";

export type CeilingDraft = {
  /** Pounds as the kit field holds them: "" for none, a decimal string, or the unreadable marker. */
  ceiling: string;
  reason: string;
};

export type CeilingDraftErrors = { ceiling?: string; reason?: string };

/**
 * What can be checked before the request is sent: a reason of 3 to 500 characters, and for the
 * platform default an amount. The ceiling's own rules (raise-only, the maximum, the lot's prices)
 * are the server's, which answers with the amounts they name.
 */
export function validateCeilingDraft(
  draft: CeilingDraft,
  rules: { amountRequired: boolean },
): CeilingDraftErrors {
  const errors: CeilingDraftErrors = {};
  const typed = draft.ceiling.trim();
  if (typed === "?" || (rules.amountRequired && typed === "")) {
    errors.ceiling = CEILING_COPY.amountMissing;
  }
  const reason = draft.reason.trim();
  if (reason.length < BID_CEILING_REASON_MIN) errors.reason = CEILING_COPY.reasonMissing;
  else if (reason.length > BID_CEILING_REASON_MAX) errors.reason = CEILING_COPY.reasonTooLong;
  return errors;
}
