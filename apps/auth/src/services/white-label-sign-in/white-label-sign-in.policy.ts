import type { WhiteLabelAssuranceFacts } from "./white-label-sign-in.ports.js";

/**
 * Who may be signed in to lax auctions, in one place.
 *
 * - Staff accounts never get a platform token: staff don't bid as clients on Bid, and the
 *   white-label site must not become a way around that. Change this only on the owner's word.
 * - Anyone whose staff or organisation policy asks for two-step verification must have passed
 *   it on this sign-in, exactly as the issuer's authorize gate requires before any code.
 */
export const STAFF_MAY_USE_WHITE_LABEL = false;

export type WhiteLabelAssuranceDecision = "allow" | "staff" | "two_step";

export function decideWhiteLabelAssurance(
  facts: WhiteLabelAssuranceFacts,
): WhiteLabelAssuranceDecision {
  if (facts.isStaff && !STAFF_MAY_USE_WHITE_LABEL) return "staff";
  if (facts.twoStepRequired && !facts.twoStepCompleted) return "two_step";
  return "allow";
}
