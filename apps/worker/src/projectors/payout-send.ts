import type pino from "pino";
import type { ProjectorDbConnection, ProjectorRunContext } from "./lib/projector.types.js";

export const PAYOUT_SEND_PROJECTOR = "payout_send";
const PAYOUT_SEND_REQUESTED = "payout.send_requested";
const BATCH = 50;

/**
 * Feeds the payout send queue from the outbox. Pressing pay (or Retry, or the sweep queuing a send
 * again) wrote `payout.send_requested`; this hands each one to the `payout-send` queue as its own
 * job, so the send runs outside this loop with its own time budget and a payout whose send keeps
 * failing never holds up the others.
 *
 * The events are read under a row lock that skips what another run holds, in the transaction that
 * moves the cursor, so two runs never take the same event and an event is never lost: when the
 * queue cannot be reached the transaction rolls back and the events are read again next time.
 * A job added twice is harmless, since a send is safe to run again at any time.
 *
 * While the payout switch is on the events are left unread, so the request is kept and goes out when
 * the switch is off again. Where Stripe is not connected the run logs an error and takes nothing,
 * so the requests wait without holding up the other projectors.
 */
export async function processPayoutSend(options: {
  ctx: ProjectorRunContext;
  log: pino.Logger;
}): Promise<void> {
  const { ctx, log } = options;
  const feed = ctx.payoutSendFeed;
  if (!feed) return;
  const gate = feed.gate();
  if (gate === "paused") {
    log.warn("payout_send_paused: requests wait until the payout switch is off");
    return;
  }
  if (gate === "stripe_not_configured") {
    // Log and return rather than throw: the registry runs projectors in sequence, so a throw here
    // would stop every projector after this one on a worker that simply has no Stripe key.
    log.error("payout_send_stripe_not_configured: requests are not taken");
    return;
  }
  await ctx.transactionRunner.runInTransaction(async (tx) => {
    const events = await ctx.domainEventReader.listLockedForProjector(
      PAYOUT_SEND_PROJECTOR,
      BATCH,
      tx as ProjectorDbConnection,
      { eventTypes: [PAYOUT_SEND_REQUESTED] },
    );
    if (events.length === 0) return;
    for (const event of events) {
      await feed.enqueue({ payoutId: event.aggregateId, eventId: event.id });
    }
    const maxId = Math.max(...events.map((event) => event.id));
    await ctx.projectorStateRepo.advanceCursorLiteralName(
      PAYOUT_SEND_PROJECTOR,
      maxId,
      tx as ProjectorDbConnection,
    );
    log.info({ queued: events.length }, "payout_send_queued");
  });
}
