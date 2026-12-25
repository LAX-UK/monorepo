import {
  BID_AMOUNT_CAPPED_NOTIFICATION_TYPE,
  bidAmountCappedDedupeKey,
  bidAmountCappedNotice,
} from "@auction/domain";
import { formatMoneyMajorWhole } from "@auction/email";
import type {
  CreateNotificationRow,
  INotificationWriteRepository,
} from "@auction/persistence/interfaces";
import type { INotificationFanoutReader } from "../../interfaces/notification-fanout.reader.js";
import type { AmountCappedAtCeilingPayload } from "./notification-fanout-helpers.js";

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
    money: (amount) => formatMoneyMajorWhole(amount) ?? amount,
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
