import {
  SALE_AGGREGATE,
  SALE_PAST_PLANNED_END_EVENT,
  type SalePastPlannedEnd,
  type SalePastPlannedEndPayload,
} from "@auction/domain";
import type {
  ISalePastPlannedEndReader,
  ITransactionRunner,
  SalePastPlannedEndCandidate,
} from "@auction/persistence/interfaces";
import type { IWorkerDomainEventSink } from "../interfaces/worker-domain-event-sink.js";

export interface ISalePastPlannedEndAlerts {
  /** Raises the alert for a sale unless it was raised before for the same planned end. True when this call raised it. */
  raise(candidate: SalePastPlannedEndCandidate, pastEnd: SalePastPlannedEnd): Promise<boolean>;
}

/**
 * Records the alert as a domain event, which the notification fan-out turns into emails to the
 * ops inbox and to staff who manage auctions. The check for an earlier alert and the write take
 * one lock per sale and planned end, so two sweeps at once raise it once.
 */
export class DomainEventSalePastPlannedEndAlerts implements ISalePastPlannedEndAlerts {
  constructor(
    private readonly runner: ITransactionRunner,
    private readonly reader: Pick<ISalePastPlannedEndReader, "lockSale" | "alerted">,
    private readonly events: IWorkerDomainEventSink,
  ) {}

  raise(candidate: SalePastPlannedEndCandidate, pastEnd: SalePastPlannedEnd): Promise<boolean> {
    return this.runner.runInTransaction(async (tx) => {
      await this.reader.lockSale(candidate.saleId, candidate.saleEndTime, tx);
      if (await this.reader.alerted(candidate.saleId, candidate.saleEndTime, tx)) return false;
      const payload: SalePastPlannedEndPayload = {
        saleId: candidate.saleId,
        saleTitle: candidate.saleTitle,
        openLots: pastEnd.openLots,
        saleEndTime: pastEnd.saleEndTime.toISOString(),
      };
      await this.events.withTx(tx).publish({
        aggregateType: SALE_AGGREGATE,
        aggregateId: candidate.saleId,
        eventType: SALE_PAST_PLANNED_END_EVENT,
        payload,
        actorUserId: null,
      });
      return true;
    });
  }
}
