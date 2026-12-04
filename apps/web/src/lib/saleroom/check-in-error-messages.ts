import { PADDLE_NUMBER_RANGE_MESSAGE } from "@auction/validators";

export const SALEROOM_CHECK_IN_ERROR_MESSAGES: Record<string, string> = {
  sale_not_saleroom: "Check-in is only available for onsite or hybrid sales.",
  sale_not_registerable: "This sale is not open for check-in.",
  user_suspended: "This client account is suspended.",
  kyc_required: "Client must complete identity verification before check-in.",
  email_not_verified: "Client must verify their email address.",
  membership_required: "Client is not a member of the selected entity.",
  entity_not_authorised: "The selected entity is not authorised to bid.",
  not_eligible_for_check_in: "This membership type cannot be checked in for in-room bidding.",
  invalid_paddle: PADDLE_NUMBER_RANGE_MESSAGE,
  paddle_numbers_exhausted: "Every paddle number in the range has been used in this sale.",
  rate_limited: "Too many attempts. Wait a moment and try again.",
};

/** A paddle number that is, or once was, held by someone else in the sale. */
export function paddleTakenMessage(paddleNumber?: number | null): string {
  return paddleNumber == null
    ? "That paddle number is already used in this sale. Choose another number."
    : `Paddle ${paddleNumber} is already used in this sale. Choose another number.`;
}

/**
 * What staff read for a refused check-in or paddle change. `paddleNumber` is the number they
 * typed, so a clash names it.
 */
export function saleroomCheckInErrorMessage(
  code: string | undefined,
  fallback: string,
  context: { paddleNumber?: number | null } = {},
): string {
  if (!code) return fallback;
  if (code === "paddle_taken") return paddleTakenMessage(context.paddleNumber);
  return SALEROOM_CHECK_IN_ERROR_MESSAGES[code] ?? fallback;
}
