import type { Database } from "@auction/db";
import type { SaleroomEventKind } from "@auction/persistence/interfaces";
import { isClosedLotStatus } from "@auction/types";
import { isSaleroomDeliveryMode } from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import type {
  ISaleroomSessionControlService,
  SaleroomServiceError,
} from "../interfaces/saleroom-service.js";
import { nextAdvanceableLotId } from "./next-advanceable-lot-id.js";
import type { SaleroomDisplayControlService } from "./saleroom-display-control.service.js";
import { type SaleroomSessionContext, publishSaleroomEvent } from "./saleroom-session-context.js";

type LiveSession = NonNullable<
  Awaited<ReturnType<SaleroomSessionContext["sessionRepo"]["findBySaleId"]>>
>;

/** The refusal for a control used on a sale that is not running: nothing in its room can change. */
function saleNotActiveRefusal(saleStatus: string): SaleroomServiceError {
  return {
    message: saleStatus === "ended" ? "This sale has ended" : "This sale is not active",
    status: 409,
    code: "sale_not_active",
  };
}

export class SaleroomSessionControlService implements ISaleroomSessionControlService {
  constructor(
    private readonly ctx: SaleroomSessionContext,
    private readonly display: SaleroomDisplayControlService,
  ) {}

  async goLive(input: {
    saleId: string;
    actorUserId: string;
  }): Promise<Result<{ sessionId: string; status: string }, SaleroomServiceError>> {
    const sale = await this.ctx.saleRepo.findById(input.saleId);
    if (!sale) return err({ message: "Sale not found", status: 404 });
    if (!isSaleroomDeliveryMode(sale.deliveryMode)) {
      return err({
        message: "Saleroom sessions are only available for onsite and hybrid sales",
        status: 400,
      });
    }
    if (sale.status !== "active") return err(saleNotActiveRefusal(sale.status));

    const session = await this.ctx.sessionRepo.upsertPending(input.saleId, input.actorUserId);
    if (session.status === "live") {
      return ok({ sessionId: session.id, status: session.status });
    }

    const startedAt = session.startedAt ?? new Date();
    await this.ctx.sessionRepo.markLive({
      sessionId: session.id,
      clerkUserId: input.actorUserId,
      startedAt,
    });

    const runRefs = await this.ctx.lotRepo.findRunOrderRefsBySaleId(input.saleId);
    const nextLotId = nextAdvanceableLotId(runRefs, session.currentLotId ?? null);
    await this.appendEventAndPublish(
      { ...session, status: "live" },
      input.saleId,
      "opened",
      {},
      input.actorUserId,
      session.currentLotId ?? null,
      nextLotId,
    );

    for (const lotRow of runRefs) {
      if (lotRow.status === "active") {
        await this.ctx.lotJobs?.cancelLotEndJob(lotRow.id);
      }
    }

    return ok({ sessionId: session.id, status: "live" });
  }

  async pause(input: {
    saleId: string;
    actorUserId: string;
  }): Promise<Result<{ sessionId: string }, SaleroomServiceError>> {
    const refusal = await this.refusalWhenSaleNotActive(input.saleId);
    if (refusal) return err(refusal);
    const session = await this.ctx.sessionRepo.findBySaleId(input.saleId);
    if (!session) return err({ message: "Saleroom session not found", status: 404 });
    if (session.status !== "live") {
      return err({ message: "Saleroom must be live to pause", status: 400 });
    }
    const { changed } = await this.ctx.sessionRepo.markPaused(session.id);
    // The room moved on between the read and the write (it was closed or paused already).
    if (!changed) return err({ message: "Saleroom must be live to pause", status: 409 });
    await this.appendEventAndPublish(
      session,
      input.saleId,
      "paused",
      {},
      input.actorUserId,
      session.currentLotId ?? null,
    );
    return ok({ sessionId: session.id });
  }

  async resume(input: {
    saleId: string;
    actorUserId: string;
  }): Promise<Result<{ sessionId: string }, SaleroomServiceError>> {
    const refusal = await this.refusalWhenSaleNotActive(input.saleId);
    if (refusal) return err(refusal);
    const session = await this.ctx.sessionRepo.findBySaleId(input.saleId);
    if (!session) return err({ message: "Saleroom session not found", status: 404 });
    if (session.status !== "paused") {
      return err({ message: "Session is not paused", status: 400 });
    }
    const { changed } = await this.ctx.sessionRepo.markResumed(session.id);
    // A Resume that raced a close finds the room ended and must not revive it.
    if (!changed) return err({ message: "Session is not paused", status: 409 });
    await this.appendEventAndPublish(
      session,
      input.saleId,
      "resumed",
      {},
      input.actorUserId,
      session.currentLotId ?? null,
    );
    return ok({ sessionId: session.id });
  }

  async advanceToLot(input: {
    saleId: string;
    lotId: string;
    actorUserId: string;
  }): Promise<Result<{ sessionId: string; currentLotId: string }, SaleroomServiceError>> {
    const refusal = await this.refusalWhenSaleNotActive(input.saleId);
    if (refusal) return err(refusal);
    const session = await this.ctx.sessionRepo.findBySaleId(input.saleId);
    if (!session) return err({ message: "Saleroom session not found; go live first", status: 404 });
    if (session.status !== "live") {
      return err({ message: "Saleroom must be live to advance lots", status: 400 });
    }

    const lotRow = await this.ctx.lotRepo.findById(input.lotId);
    if (!lotRow || lotRow.saleId !== input.saleId) {
      return err({ message: "Lot not found on this sale", status: 404 });
    }

    if (isClosedLotStatus(lotRow.status)) {
      return err({
        message: "This lot has already closed and cannot be put on the block",
        status: 400,
      });
    }

    if (lotRow.status === "scheduled") {
      await this.ctx.lotLifecycle.processActivateJob(input.lotId);
    }

    const activeLot = await this.ctx.lotRepo.findById(input.lotId);
    if (!activeLot || activeLot.status !== "active") {
      return err({
        message: "Lot must be active before it can be put on the block",
        status: 400,
      });
    }

    await this.ctx.sessionRepo.setCurrentLot(session.id, input.lotId);
    await this.display.clearDisplayOverlayIfAny(input.saleId);
    await this.appendEventAndPublish(
      session,
      input.saleId,
      "advanced_to_lot",
      { lotId: input.lotId },
      input.actorUserId,
      input.lotId,
    );
    return ok({ sessionId: session.id, currentLotId: input.lotId });
  }

  async hammerCurrentLot(input: {
    saleId: string;
    actorUserId: string;
    lotId?: string;
  }): Promise<Result<{ lotId: string }, SaleroomServiceError>> {
    return this.resolveLotOutcome(input, {
      finalize: (lotId, inOutcomeTransaction) =>
        this.ctx.lotLifecycle.finalizeActiveLotFromClerkHammer(lotId, { inOutcomeTransaction }),
      failureMessage: "Could not hammer this lot (not active or already closed)",
      eventKind: "hammer",
    });
  }

  async noSaleCurrentLot(input: {
    saleId: string;
    actorUserId: string;
    lotId?: string;
  }): Promise<Result<{ lotId: string }, SaleroomServiceError>> {
    return this.resolveLotOutcome(input, {
      finalize: (lotId, inOutcomeTransaction) =>
        this.ctx.lotLifecycle.noSaleEndActiveLotFromClerk(lotId, { inOutcomeTransaction }),
      failureMessage: "Could not declare no sale for this lot",
      eventKind: "no_sale",
    });
  }

  async closeSession(input: {
    saleId: string;
    actorUserId: string;
  }): Promise<Result<{ sessionId: string }, SaleroomServiceError>> {
    const session = await this.ctx.sessionRepo.findBySaleId(input.saleId);
    if (!session) return err({ message: "Saleroom session not found", status: 404 });
    // The clerk closes the room once every lot is done. Pause is the tool for a break, and ending the
    // sale in its admin page finishes it early. A sale that has already ended is the exception: its
    // room must always be closable, so a leftover open lot closes unsold below instead of blocking.
    const sale = await this.ctx.saleRepo.findById(input.saleId);
    if (sale?.status === "active" || sale?.status === "scheduled") {
      const lots = await this.ctx.lotRepo.findRunOrderRefsBySaleId(input.saleId);
      if (lots.some((l) => l.status === "scheduled" || l.status === "active")) {
        return err({
          message:
            "This sale still has lots to offer. Use Pause for a break, or end the sale from its admin page to finish early.",
          status: 409,
          code: "lots_still_open",
        });
      }
    }
    // The cleanup comes first and every step of it is safe to repeat, so a close that failed part
    // way can be finished by closing again. The session is marked ended last: until then the room
    // still reads as open and the close can be retried, and only the close that changes the row
    // tells anybody, so two closes at once publish once.
    await this.ctx.telephoneBidBookingService?.closeAllOpenForSale(input.saleId);
    // A lot opened since the check above closes unsold rather than staying open in a closed room.
    await this.ctx.lotLifecycle.closeActiveLotsUnsold(input.saleId);
    const { changed } = await this.ctx.sessionRepo.markEnded(session.id, new Date());
    if (!changed) return ok({ sessionId: session.id });
    await this.appendEventAndPublish(
      session,
      input.saleId,
      "closed",
      {},
      input.actorUserId,
      null,
      null,
    );
    return ok({ sessionId: session.id });
  }

  /** The refusal for a control used on a sale that is not running, or null when it may go on. */
  private async refusalWhenSaleNotActive(saleId: string): Promise<SaleroomServiceError | null> {
    const sale = await this.ctx.saleRepo.findById(saleId);
    if (!sale) return { message: "Sale not found", status: 404 };
    return sale.status === "active" ? null : saleNotActiveRefusal(sale.status);
  }

  private async resolveLotOutcome(
    input: { saleId: string; actorUserId: string; lotId?: string },
    options: {
      finalize: (
        lotId: string,
        inOutcomeTransaction: (tx: Database) => Promise<void>,
      ) => Promise<unknown>;
      failureMessage: string;
      eventKind: Extract<SaleroomEventKind, "hammer" | "no_sale">;
    },
  ): Promise<Result<{ lotId: string }, SaleroomServiceError>> {
    const session = await this.ctx.sessionRepo.findBySaleId(input.saleId);
    if (!session) return err({ message: "Saleroom session not found", status: 404 });
    if (session.status !== "live") {
      return err({ message: "Saleroom must be live", status: 400 });
    }
    const lotId = session.currentLotId;
    // The clerk names the lot they saw. A hammer that arrives late, or from a second tab, after
    // the room has moved on must not end whichever lot is on the block now.
    if (input.lotId !== undefined && input.lotId !== lotId) {
      return err({
        message: "This lot is no longer on the block",
        status: 409,
        code: "lot_not_on_block",
      });
    }
    if (!lotId) {
      return err({
        message: options.eventKind === "hammer" ? "No current lot to hammer" : "No current lot",
        status: 400,
      });
    }

    // Take the lot off the block in the same transaction as its outcome write, and only if it is
    // still the session's current lot. An advance that has already put the next lot up wins.
    let clearedFromBlock = false;
    const outcome = await options.finalize(lotId, async (tx) => {
      ({ cleared: clearedFromBlock } = await this.ctx.sessionRepo.clearCurrentLotIfCurrent(
        { sessionId: session.id, lotId },
        tx,
      ));
    });
    if (!outcome) {
      return err({ message: options.failureMessage, status: 400 });
    }

    // What is on the block once the outcome has committed. When this lot was cleared the run order
    // still anchors on it (the next lot is the one after it). When an advance won the race, the
    // lot it put up is current, and the next lot must be computed from that one.
    const lotOnBlockAfterOutcome = clearedFromBlock
      ? null
      : ((await this.ctx.sessionRepo.findBySaleId(input.saleId))?.currentLotId ?? null);
    const runOrderAnchorLotId = lotOnBlockAfterOutcome ?? lotId;

    const eventPayload =
      options.eventKind === "hammer"
        ? (() => {
            const hammer = outcome as { winnerId: string | null; voided: boolean };
            return {
              lotId,
              clearedFromBlock,
              lotStatus: hammer.voided ? ("voided" as const) : ("ended" as const),
              winnerId: hammer.winnerId,
              ...(hammer.voided
                ? {}
                : {
                    lotOutcome: (hammer.winnerId ? "sold" : "no_sale") as "sold" | "no_sale",
                  }),
            };
          })()
        : {
            lotId,
            clearedFromBlock,
            lotStatus: "ended" as const,
            winnerId: null,
            lotOutcome: "no_sale" as const,
          };

    await this.ctx.lotJobs?.cancelLotJobs(lotId);
    // The overlay belongs to whatever is on the block; leave it alone if the room has moved on.
    if (clearedFromBlock) await this.display.clearDisplayOverlayIfAny(input.saleId);
    await this.ctx.telephoneBidBookingService?.completeLinesForLot(input.saleId, lotId);
    await this.appendEventAndPublish(
      session,
      input.saleId,
      options.eventKind,
      eventPayload,
      input.actorUserId,
      runOrderAnchorLotId,
    );
    return ok({ lotId });
  }

  private async appendEventAndPublish(
    session: LiveSession,
    saleId: string,
    kind: SaleroomEventKind,
    payload: Record<string, unknown>,
    actorUserId: string,
    currentLotIdForNext: string | null,
    nextLotIdOverride?: string | null,
  ): Promise<void> {
    const nextLotId =
      nextLotIdOverride !== undefined
        ? nextLotIdOverride
        : nextAdvanceableLotId(
            await this.ctx.lotRepo.findRunOrderRefsBySaleId(saleId),
            currentLotIdForNext,
          );

    const payloadWithNext = { ...payload, nextLotId };

    await this.ctx.sessionRepo.appendEvent({
      sessionId: session.id,
      kind,
      payload: payloadWithNext,
      actorUserId,
    });
    await publishSaleroomEvent(this.ctx.redis, saleId, { kind, ...payloadWithNext });
  }
}
