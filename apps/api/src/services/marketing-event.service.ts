import type { Database } from "@auction/db";
import type { MarketingEvent } from "@auction/types";
import { Counter } from "prom-client";
import { type AppLogger, createBaseLogger } from "../lib/logger.js";
import type { IMarketingConsentGate } from "./interfaces/marketing-consent-gate.js";
import type { IMarketingEventOutboxRepository } from "./interfaces/marketing-event-outbox.js";
import type { IMarketingEventQueue } from "./interfaces/marketing-event-queue.js";
import type { IMarketingEventService } from "./interfaces/marketing-event-service.js";

const marketingEnqueueErrorTotal = new Counter({
  name: "marketing_events_enqueue_error_total",
  help: "BullMQ enqueue failures for marketing events (outbox poller will recover)",
  labelNames: ["name"] as const,
});

const marketingEmitErrorTotal = new Counter({
  name: "marketing_events_emit_error_total",
  help: "Outbox append failures during emit (business flow continues)",
  labelNames: ["name"] as const,
});

export class MarketingEventService implements IMarketingEventService {
  private readonly log: AppLogger;

  constructor(
    private readonly outbox: IMarketingEventOutboxRepository,
    private readonly queue: IMarketingEventQueue,
    private readonly consentGate: IMarketingConsentGate,
    logger?: AppLogger,
  ) {
    this.log =
      logger ??
      createBaseLogger({ LOG_LEVEL: "fatal", NODE_ENV: "test" }).child({
        module: "marketing-event",
      });
  }

  async stage(event: MarketingEvent, tx: Database): Promise<boolean> {
    if (!this.consentGate.isAllowed(event)) {
      await this.outbox.markSkipped(event, "consent_denied", tx);
      return false;
    }
    return this.outbox.append(event, tx);
  }

  async emit(event: MarketingEvent): Promise<void> {
    try {
      if (!this.consentGate.isAllowed(event)) {
        await this.outbox.markSkipped(event, "consent_denied");
        return;
      }
      const inserted = await this.outbox.append(event);
      if (!inserted) return;
      await this.enqueue(event);
    } catch (err) {
      marketingEmitErrorTotal.inc({ name: event.name });
      // The event id can embed a user id, so only the event name is logged.
      this.log.error({ name: event.name, err }, "marketing emit failed; business flow continues");
    }
  }

  async enqueue(event: MarketingEvent): Promise<void> {
    // Staged events were gated already; this keeps a caller that skipped stage() from bypassing it.
    if (!this.consentGate.isAllowed(event)) {
      this.log.debug({ name: event.name }, "marketing event enqueue denied by consent gate");
      return;
    }
    try {
      await this.queue.enqueue(event);
    } catch (err) {
      marketingEnqueueErrorTotal.inc({ name: event.name });
      this.log.error(
        { name: event.name, err },
        "marketing BullMQ enqueue failed; outbox poller will recover",
      );
    }
  }
}
