import type { Database } from "@auction/db";
import type {
  CreateNotificationRow,
  ILotSellerNoticeRecipientReader,
  NotificationPayload,
  StageNotificationOutboxInput,
} from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import type { INotificationFactory } from "./ports.js";

function toPayload(row: CreateNotificationRow): NotificationPayload {
  return {
    type: row.type,
    title: row.title,
    message: row.message,
    lotId: row.lotId,
    submissionId: row.submissionId,
    legalEntityId: row.legalEntityId,
    ...(row.meta != null ? { meta: row.meta } : {}),
  };
}

/**
 * Stages the "your lot has ended" notice for the selling account's people.
 * Every close path (timed close in the API, timed close in the worker, buy-now) uses
 * this one implementation, so the recipient rule cannot drift between them.
 */
export class LotEndedSellerNoticeStager {
  constructor(
    private readonly recipients: ILotSellerNoticeRecipientReader,
    private readonly factory: Pick<INotificationFactory, "createEndedSeller">,
  ) {}

  async stage(params: {
    lot: Lot;
    /** Present when the lot sold; omitted for an unsold close. */
    hammerPrice?: string;
    tx: Database;
    stageRow: (input: StageNotificationOutboxInput, tx: Database) => Promise<unknown>;
  }): Promise<void> {
    const sellerEntityId = params.lot.sellerLegalEntityId;
    if (!sellerEntityId) return;
    const userIds = await this.recipients.listSellerNoticeUserIds(sellerEntityId, params.tx);
    for (const userId of userIds) {
      await params.stageRow(
        {
          userId,
          payload: toPayload(
            this.factory.createEndedSeller(params.lot, userId, {
              ...(params.hammerPrice ? { hammerPrice: params.hammerPrice } : {}),
            }),
          ),
          idempotencyKey: `lot_ended_seller:${params.lot.id}:${userId}`,
        },
        params.tx,
      );
    }
  }
}
