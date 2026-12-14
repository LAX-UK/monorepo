import { Sentry } from "@auction/observability";
import type { AppLogger } from "../../lib/logger.js";
import type { ISaleEndRoomCloser } from "../interfaces/sale-end-room-closer.js";
import type { ISaleroomSessionControlService } from "../interfaces/saleroom-service.js";

/**
 * Closes the room of a sale that has just ended, through the room's own close command (session
 * ended, open telephone bookings closed, the "closed" event published).
 *
 * This runs after the sale's end has committed, not inside it: closing the room publishes to
 * Redis and closes telephone bookings, which a database rollback could not undo. The sale stays
 * ended whatever happens here. A sale with no room needs nothing, and a room that is already
 * closed is left alone. A room that cannot be closed is logged and sent to Sentry, and it stays
 * open for staff to close from the clerk console; the left-open sweep raises it as well once the
 * sale's planned end has passed.
 */
export class SaleEndRoomCloser implements ISaleEndRoomCloser {
  constructor(
    private readonly room: Pick<ISaleroomSessionControlService, "closeSession">,
    private readonly log: Pick<AppLogger, "error">,
  ) {}

  async closeAfterSaleEnded(input: { saleId: string; actorUserId: string }): Promise<void> {
    try {
      const result = await this.room.closeSession(input);
      if (result.isOk()) return;
      // A sale that never had a room has nothing to close.
      if (result.error.status === 404) return;
      this.report(input.saleId, new Error(result.error.message));
    } catch (err) {
      this.report(input.saleId, err);
    }
  }

  private report(saleId: string, err: unknown): void {
    this.log.error({ err, saleId }, "sale_end_room_close_failed");
    Sentry.captureException(err, {
      tags: { flow: "sale_end_room_close" },
      extra: { saleId },
    });
  }
}
