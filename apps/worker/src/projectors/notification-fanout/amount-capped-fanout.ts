import {
  BID_AMOUNT_CAPPED_NOTIFICATION_TYPE,
  bidAmountCappedDedupeKey,
  bidAmountCappedNotice,
} from "@auction/domain";
import type {
  CreateNotificationRow,
  INotificationWriteRepository,
} from "@auction/persistence/interfaces";
import type { INotificationFanoutReader } from "../../interfaces/notification-fanout.reader.js";
import type { AmountCappedAtCeilingPayload } from "./notification-fanout-helpers.js";

const GBP_WHOLE = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const GBP_PENCE = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

/** Money as the lot page prints it: whole pounds when there are no pence ("£100,000,000"). */
export function formatCappedMoney(amount: string): string {
  const value = Number.parseFloat(amount);
  if (!Number.isFinite(value)) return amount;
  return Number.isInteger(value) ? GBP_WHOLE.format(value) : GBP_PENCE.format(value);
}

/** The in-app row for one capped maximum; the key makes a repeat of the same maximum a no-op. */
export function amountCappedRow(input: {
  payload: AmountCappedAtCeilingPayload;
  lotNumber: number | null;
  legalEntityId: string | null;
}): CreateNotificationRow {
  const { payload } = input;
  const notice = bidAmountCappedNotice({
    lotNumber: input.lotNumber,
    ceiling: payload.ceiling,
    money: formatCappedMoney,
  });
  return {
    userId: payload.bidder_user_id,
    type: BID_AMOUNT_CAPPED_NOTIFICATION_TYPE,
    ...notice,
    lotId: payload.lot_id,
    legalEntityId: input.legalEntityId,
    dedupeKey: bidAmountCappedDedupeKey({
      bidderUserId: payload.bidder_user_id,
      lotId: payload.lot_id,
      amount: payload.amount,
      ceiling: payload.ceiling,
    }),
  };
}

/**
 * Tells the bidder, once per maximum, that it was lowered to the bid ceiling. The proxy and the
 * absentee replay can cap the same maximum many times; they all record the event, and the key
 * lets only the first write a notice. In the app only: the bidder's switch and their mutes apply
 * where the notice is written.
 */
export async function fanoutAmountCappedAtCeiling(options: {
  notificationFanoutReader: INotificationFanoutReader;
  notificationWriteRepo: INotificationWriteRepository;
  /** The account the maximum was left for; `null` for the person's own. */
  legalEntityId: string | null;
  payload: AmountCappedAtCeilingPayload;
}): Promise<void> {
  const { payload } = options;
  if (!payload?.bidder_user_id || !payload.lot_id || !payload.ceiling || !payload.amount) return;
  const lotNumber = await options.notificationFanoutReader.getLotNumber(payload.lot_id);
  await options.notificationWriteRepo.createMany([
    amountCappedRow({ payload, lotNumber, legalEntityId: options.legalEntityId }),
  ]);
}
