import { LOT_STATUS_CHANGED_CODE } from "@auction/persistence/lib";
import type { CreateLotInput } from "@auction/types";
import { LotError } from "../../lib/errors.js";

export const LIVE_LOT_BIDDING_LOCKED_MESSAGE =
  "This lot is now live — bidding fields can no longer be edited";
export const LOT_CHANGED_MESSAGE = "This lot was changed by someone else. Reload and try again.";

export const LIVE_LOT_BIDDING_LOCKED_CODE = "lot_live_bidding_locked";

/**
 * The only fields staff may change once a lot is open for bidding. Everything else (prices,
 * reserve, increments, auction type, start and end time, sale) is frozen: bids stand on them,
 * and the close time only moves through the extension path.
 */
const LIVE_EDITABLE_FIELDS: ReadonlySet<string> = new Set(["images"]);

/** True when the edit touches a field that must not change on a live lot. */
export function touchesFieldsFrozenOnLiveLot(input: Partial<CreateLotInput>): boolean {
  return Object.entries(input).some(
    ([field, value]) => value !== undefined && !LIVE_EDITABLE_FIELDS.has(field),
  );
}

export function liveLotBiddingLockedError(): LotError {
  return new LotError(LIVE_LOT_BIDDING_LOCKED_MESSAGE, 409, LIVE_LOT_BIDDING_LOCKED_CODE);
}

export function lotChangedUnderEditError(): LotError {
  return new LotError(LOT_CHANGED_MESSAGE, 409, LOT_STATUS_CHANGED_CODE);
}

/** The repository refused a status-guarded update because the lot had moved on. */
export function isLotStatusChanged(error: unknown): boolean {
  return error instanceof LotError && error.code === LOT_STATUS_CHANGED_CODE;
}
