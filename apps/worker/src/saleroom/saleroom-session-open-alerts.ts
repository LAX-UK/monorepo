import {
  SALEROOM_SESSION_AGGREGATE,
  SALEROOM_SESSION_LEFT_OPEN_EVENT,
  type SaleroomSessionLeftOpen,
  type SaleroomSessionLeftOpenPayload,
} from "@auction/domain";
import type {
  ISaleroomSessionOpenSweepReader,
  ITransactionRunner,
  SaleroomSessionOpenCandidate,
} from "@auction/persistence/interfaces";
import type { IWorkerDomainEventSink } from "../interfaces/worker-domain-event-sink.js";

export interface ISaleroomSessionOpenAlerts {
  /**
   * Raises the alert for a session unless one was already raised for `alertDay` (the sweep's own
   * UTC day key), so a session left open is raised once a day, however often the sweep looks again. True when this
   * call raised it.
   */
  raise(
    candidate: SaleroomSessionOpenCandidate,
    leftOpen: SaleroomSessionLeftOpen,
    alertDay: string,
  ): Promise<boolean>;
}

/**
 * Records the alert as a domain event, which the notification fan-out turns into emails to the
 * ops inbox and to staff who manage auctions (the same route as the other staff alerts). The
 * check for an earlier alert and the write take one lock per session, so two sweeps at once
 * raise it once.
 */
export class DomainEventSaleroomSessionOpenAlerts implements ISaleroomSessionOpenAlerts {
  constructor(
    private readonly runner: ITransactionRunner,
    private readonly reader: Pick<ISaleroomSessionOpenSweepReader, "lockSession" | "alertedOn">,
    private readonly events: IWorkerDomainEventSink,
  ) {}

  raise(
    candidate: SaleroomSessionOpenCandidate,
    leftOpen: SaleroomSessionLeftOpen,
    alertDay: string,
  ): Promise<boolean> {
    return this.runner.runInTransaction(async (tx) => {
      await this.reader.lockSession(candidate.sessionId, tx);
      if (await this.reader.alertedOn(candidate.sessionId, alertDay, tx)) return false;
      const payload: SaleroomSessionLeftOpenPayload = {
        saleId: candidate.saleId,
        saleTitle: candidate.saleTitle,
        status: candidate.status,
        idleHours: leftOpen.idleHours,
        saleEndTime: leftOpen.saleEndTime.toISOString(),
        alertDay,
      };
      await this.events.withTx(tx).publish({
        aggregateType: SALEROOM_SESSION_AGGREGATE,
        aggregateId: candidate.sessionId,
        eventType: SALEROOM_SESSION_LEFT_OPEN_EVENT,
        payload,
        actorUserId: null,
      });
      return true;
    });
  }
}
