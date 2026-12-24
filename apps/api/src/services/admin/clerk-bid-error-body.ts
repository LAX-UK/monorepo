import {
  BID_AMOUNT_REFUSAL_STATUS,
  type StaffBidLimitRefusal,
  staffBidLimitRefusalFrom,
} from "@auction/domain";

export type ClerkBidErrorBody = {
  error: string;
  code?: string;
  /** Present when a limit refused the bid: which limit and how much it allows. */
  refusal?: StaffBidLimitRefusal;
  /**
   * Present for a refusal of the bid amount rules: for a large amount, the confirmation token to
   * send back with the same bid; for the ceiling, the ceiling and the highest amount that fits.
   */
  details?: Readonly<Record<string, string>>;
};

/** Whether a code is one the amount rules raise, whose facts the console needs. */
function isBidAmountRefusal(code: string | undefined): boolean {
  return code !== undefined && Object.hasOwn(BID_AMOUNT_REFUSAL_STATUS, code);
}

/**
 * The clerk console's answer to a refused paddle or telephone bid. A limit refusal carries the
 * limit, so the console can say which one stopped the bid, how much it allows and what to do.
 */
export function clerkBidErrorBody(error: {
  message: string;
  code?: string | undefined;
  details?: Readonly<Record<string, string>> | undefined;
}): ClerkBidErrorBody {
  const refusal = staffBidLimitRefusalFrom(error.code, error.details);
  return {
    error: error.message,
    ...(error.code ? { code: error.code } : {}),
    ...(refusal ? { refusal } : {}),
    ...(isBidAmountRefusal(error.code) && error.details ? { details: error.details } : {}),
  };
}
