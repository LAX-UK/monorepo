import type pino from "pino";
import type { ProjectorRunContext } from "./lib/projector.types.js";

export const PAYOUT_SEND_PROJECTOR = "payout_send";

/**
 * Sends a payout's transfers when pay is pressed, and again when the send is queued again. The
 * press only moved the payout to `sending` and wrote `payout.send_requested`; this is the only
 * thing that creates the transfers. The send is safe to run again at any time: it resumes what was
 * written, finds what Stripe already holds, and never creates a transfer twice.
 *
 * An event that fails stops the run where it is and is tried again next time; a payout that is
 * not `sending` any more, or is waiting on Stripe, is simply passed over (the sweep raises it).
 */
export async function processPayoutSend(options: {
  ctx: ProjectorRunContext;
  log: pino.Logger;
}): Promise<void> {
  const { ctx, log } = options;
  const { projectorStateRepo, domainEventReader, payoutSend } = ctx;
  if (!payoutSend) return;
  const cursor = await projectorStateRepo.getCursor(PAYOUT_SEND_PROJECTOR);
  const rows = await domainEventReader.listAfterCursor(cursor, {
    eventTypes: ["payout.send_requested"],
    limit: 20,
  });
  if (rows.length === 0) return;
  let maxId = cursor;
  for (const row of rows) {
    try {
      const result = await payoutSend.execute(row.aggregateId);
      log.info({ eventId: row.id, payoutId: row.aggregateId, result }, "payout_send_finished");
      maxId = row.id;
    } catch (err) {
      log.error({ err, eventId: row.id, payoutId: row.aggregateId }, "payout_send_failed");
      break;
    }
  }
  if (maxId > cursor) await projectorStateRepo.advanceCursor(PAYOUT_SEND_PROJECTOR, maxId);
}
