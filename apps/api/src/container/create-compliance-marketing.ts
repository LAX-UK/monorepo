import type { Database } from "@auction/db";
import type { IAttributionStore, IClickIdStore } from "@auction/marketing-events";
import {
  DrizzleMarketingConsentRecordRepository,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { BullmqMarketingEventQueue } from "../infrastructure/bullmq-marketing-event.queue.js";
import { CachedAttributionStore } from "../infrastructure/cached-attribution.store.js";
import { CachedClickIdStore } from "../infrastructure/cached-click-id.store.js";
import { DrizzleMarketingEventOutboxRepository } from "../infrastructure/drizzle-marketing-event-outbox.repository.js";
import { EventMarketingConsentGate } from "../infrastructure/header-marketing-consent.gate.js";
import { NoopMarketingEventOutboxRepository } from "../infrastructure/noop-marketing-event-outbox.repository.js";
import { NoopMarketingEventQueue } from "../infrastructure/noop-marketing-event.queue.js";
import { PostgresAttributionStore } from "../infrastructure/postgres-attribution.store.js";
import { PostgresClickIdStore } from "../infrastructure/postgres-click-id.store.js";
import { RedisAttributionStore } from "../infrastructure/redis-attribution.store.js";
import { RedisClickIdStore } from "../infrastructure/redis-click-id.store.js";
import { createBaseLogger } from "../lib/logger.js";
import {
  getMarketingEventsConfig,
  isMarketingAttributionEnabled,
} from "../lib/marketing-events-enabled.js";
import type { IMarketingConsentRecorder } from "../services/interfaces/marketing-consent-recorder.js";
import type { IMarketingEventService } from "../services/interfaces/marketing-event-service.js";
import type { IServerConversions } from "../services/interfaces/server-conversions.js";
import { MarketingEventService } from "../services/marketing-event.service.js";
import { serverConversionsForMode } from "../services/marketing/carried-consent-conversions.service.js";
import { MarketingConsentRecorder } from "../services/marketing/marketing-consent-recorder.service.js";
import type { ContainerInfra } from "./create-infra.js";

export type ComplianceMarketingSlice = {
  marketingEventService: IMarketingEventService;
  clickIdStore: IClickIdStore;
  attributionStore: IAttributionStore;
  marketingAttributionEnabled: boolean;
  marketingConsentRecorder: IMarketingConsentRecorder;
  /** Builds the Purchase and CompleteRegistration that need no browser request. */
  serverConversions: IServerConversions;
};

export function createComplianceMarketing(input: {
  env: Env;
  db: Database;
  infra: ContainerInfra;
}): ComplianceMarketingSlice {
  const { env, db, infra } = input;
  const { redis, marketingEventsBullQueue } = infra;
  const marketingConfig = getMarketingEventsConfig(env);
  const marketingEnabled = marketingConfig !== undefined;
  const clickIdStore: IClickIdStore = marketingEnabled
    ? new CachedClickIdStore(new PostgresClickIdStore(db), new RedisClickIdStore(redis))
    : new RedisClickIdStore(redis);
  // Keep deletion available even while publisher/enrichment flags are disabled.
  const attributionStore: IAttributionStore = new CachedAttributionStore(
    new PostgresAttributionStore(db),
    new RedisAttributionStore(redis),
  );
  const marketingAttributionEnabled = isMarketingAttributionEnabled(env);
  const marketingOutbox = marketingEnabled
    ? new DrizzleMarketingEventOutboxRepository(db)
    : new NoopMarketingEventOutboxRepository();
  const marketingConsentGate = new EventMarketingConsentGate();
  const marketingEventQueue = marketingEnabled
    ? new BullmqMarketingEventQueue(marketingEventsBullQueue)
    : new NoopMarketingEventQueue();
  const marketingEventService = new MarketingEventService(
    marketingOutbox,
    marketingEventQueue,
    marketingConsentGate,
    createBaseLogger(env).child({ module: "marketing-event" }),
  );
  const recordsIn = (tx: Database) => new DrizzleMarketingConsentRecordRepository(tx);
  const marketingConsentRecorder = new MarketingConsentRecorder(
    recordsIn(db),
    env.MARKETING_CONSENT_CARRY,
    createBaseLogger(env).child({ module: "marketing-consent-record" }),
    { transactions: new DrizzleTransactionRunner(db), recordsIn, outbox: marketingOutbox },
  );
  const serverConversions = serverConversionsForMode(env.MARKETING_CONSENT_CARRY, [
    recordsIn,
    marketingEventService,
    createBaseLogger(env).child({ module: "marketing-carried-conversion" }),
  ]);
  return {
    marketingEventService,
    clickIdStore,
    attributionStore,
    marketingAttributionEnabled,
    marketingConsentRecorder,
    serverConversions,
  };
}
