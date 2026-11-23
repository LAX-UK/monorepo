import type {
  IWebhookEventRepository,
  WebhookEventDrainRow,
} from "@auction/persistence/interfaces";
import {
  ZOHO_ARTWORK_WEBHOOK_SOURCE,
  ZOHO_BOOKS_NOTICE_MODULES,
  ZOHO_BOOKS_WEBHOOK_SOURCE,
  ZOHO_PRINT_PRODUCT_WEBHOOK_SOURCE,
  ZOHO_QC_MODULES,
  ZOHO_QC_WEBHOOK_SOURCE,
  type ZohoBooksNoticeModule,
  type ZohoQcModule,
} from "@auction/queues";
import type { Logger } from "pino";
import type { WorkerEnv } from "../env.js";
import type { WebhookEventStoredPayload } from "./webhook-event-payload.js";

/**
 * Thrown by a source handler that cannot act yet and must not consume the event: the row stays
 * unprocessed, its attempt is given back, and the drain picks it up once the handler exists.
 */
class WebhookEventDeferred extends Error {}

export type ProcessInboundWebhookDeps = {
  env: WorkerEnv;
  log: Logger;
  webhookEvents: IWebhookEventRepository;
  syncXeroInvoiceWebhook?: (input: {
    tenantId: string;
    resourceId: string;
    eventKey: string;
  }) => Promise<void>;
  /** Reads the Zoho Product a notice names and brings it into the artwork register. */
  processZohoArtworkNotice?: (input: { productId: string; eventKey: string }) => Promise<void>;
  /**
   * Reads the Zoho print run (`Print_Products`) a notice names and reports what the catalogue
   * sync would do; ignores it while `ZOHO_PRINT_CATALOGUE_MODE` is off.
   */
  processZohoPrintProductNotice?: (input: { recordId: string; eventKey: string }) => Promise<void>;
  /** Reads the Zoho job record a quality check notice names and moves its LAX print on. */
  processZohoQcNotice?: (input: {
    module: ZohoQcModule;
    recordId: string;
    modifiedTime?: string;
  }) => Promise<void>;
  /**
   * Reads again from Books the document a signed Books notice named (a hint only). Absent while
   * Books is not configured: such a notice is then marked processed with nothing read.
   */
  processZohoBooksNotice?: (input: {
    organizationId: string;
    module: ZohoBooksNoticeModule;
    entityId: string;
    eventKey: string;
  }) => Promise<void>;
};

function parseStoredPayload(payload: unknown): WebhookEventStoredPayload | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  if (!record.body || typeof record.body !== "object") return null;
  const routing =
    record.routing && typeof record.routing === "object"
      ? (record.routing as WebhookEventStoredPayload["routing"])
      : {};
  return {
    body: record.body as Record<string, unknown>,
    routing,
  };
}

async function dispatchXeroInvoiceWebhook(
  deps: ProcessInboundWebhookDeps,
  row: WebhookEventDrainRow,
  stored: WebhookEventStoredPayload,
): Promise<void> {
  const tenantId = stored.routing.tenantId;
  const resourceId = stored.routing.resourceId;
  if (typeof tenantId !== "string" || typeof resourceId !== "string") {
    throw new Error("xero webhook missing tenantId/resourceId routing");
  }
  if (String(stored.routing.eventCategory ?? "INVOICE").toUpperCase() !== "INVOICE") {
    return;
  }
  if (!deps.syncXeroInvoiceWebhook) {
    throw new Error("xero webhook processor not configured");
  }
  await deps.syncXeroInvoiceWebhook({
    tenantId,
    resourceId,
    eventKey: row.eventKey,
  });
}

async function dispatchZohoArtworkNotice(
  deps: ProcessInboundWebhookDeps,
  row: WebhookEventDrainRow,
  stored: WebhookEventStoredPayload,
): Promise<void> {
  const productId = stored.routing.productId;
  if (typeof productId !== "string" || productId === "") {
    throw new Error("zoho artwork notice missing productId routing");
  }
  if (!deps.processZohoArtworkNotice) {
    throw new Error("zoho artwork processor not configured");
  }
  await deps.processZohoArtworkNotice({ productId, eventKey: row.eventKey });
}

async function dispatchZohoPrintProductNotice(
  deps: ProcessInboundWebhookDeps,
  row: WebhookEventDrainRow,
  stored: WebhookEventStoredPayload,
): Promise<void> {
  const recordId = stored.routing.recordId;
  if (typeof recordId !== "string" || recordId === "") {
    throw new Error("zoho print notice missing recordId routing");
  }
  if (!deps.processZohoPrintProductNotice) {
    throw new WebhookEventDeferred("zoho print notice processor not configured");
  }
  await deps.processZohoPrintProductNotice({ recordId, eventKey: row.eventKey });
}

async function dispatchZohoBooksNotice(
  deps: ProcessInboundWebhookDeps,
  row: WebhookEventDrainRow,
  stored: WebhookEventStoredPayload,
): Promise<void> {
  // Only Books' ids are read from the stored notice; the worker reads the document itself.
  const { organizationId, module, entityId } = stored.routing as Record<string, unknown>;
  if (
    typeof organizationId !== "string" ||
    typeof entityId !== "string" ||
    typeof module !== "string" ||
    !(ZOHO_BOOKS_NOTICE_MODULES as readonly string[]).includes(module)
  ) {
    throw new Error("zoho books notice missing routing");
  }
  if (!deps.processZohoBooksNotice) {
    deps.log.info({ eventKey: row.eventKey }, "zoho books notice ignored: Books not configured");
    return;
  }
  await deps.processZohoBooksNotice({
    organizationId,
    module: module as ZohoBooksNoticeModule,
    entityId,
    eventKey: row.eventKey,
  });
}

async function dispatchZohoQcNotice(
  deps: ProcessInboundWebhookDeps,
  _row: WebhookEventDrainRow,
  stored: WebhookEventStoredPayload,
): Promise<void> {
  const { module, recordId, modifiedTime } = stored.routing as Record<string, unknown>;
  if (
    typeof recordId !== "string" ||
    recordId === "" ||
    !(ZOHO_QC_MODULES as readonly unknown[]).includes(module)
  ) {
    throw new Error("zoho qc notice missing routing");
  }
  if (!deps.processZohoQcNotice) {
    throw new WebhookEventDeferred("zoho qc sync is off");
  }
  await deps.processZohoQcNotice({
    module: module as ZohoQcModule,
    recordId,
    ...(typeof modifiedTime === "string" ? { modifiedTime } : {}),
  });
}

type WebhookSourceHandler = (
  deps: ProcessInboundWebhookDeps,
  row: WebhookEventDrainRow,
  stored: WebhookEventStoredPayload,
) => Promise<void>;

/** One handler per inbound webhook source; a source with none is logged and marked processed. */
const SOURCE_HANDLERS: Readonly<Record<string, WebhookSourceHandler>> = {
  xero: dispatchXeroInvoiceWebhook,
  [ZOHO_ARTWORK_WEBHOOK_SOURCE]: dispatchZohoArtworkNotice,
  [ZOHO_BOOKS_WEBHOOK_SOURCE]: dispatchZohoBooksNotice,
  [ZOHO_PRINT_PRODUCT_WEBHOOK_SOURCE]: dispatchZohoPrintProductNotice,
  [ZOHO_QC_WEBHOOK_SOURCE]: dispatchZohoQcNotice,
};

async function dispatchWebhookRow(
  deps: ProcessInboundWebhookDeps,
  row: WebhookEventDrainRow,
): Promise<void> {
  const stored = parseStoredPayload(row.payload);
  if (!stored) {
    throw new Error("invalid webhook_event payload shape");
  }

  const handler = SOURCE_HANDLERS[row.source];
  if (handler) {
    await handler(deps, row, stored);
    return;
  }

  deps.log.info({ source: row.source, eventKey: row.eventKey }, "webhook source has no processor");
}

export async function processInboundWebhookEvent(
  deps: ProcessInboundWebhookDeps,
  eventKey: string,
  leaseMs = 120_000,
): Promise<void> {
  if (!deps.env.WEBHOOK_EVENTS_PROCESS) {
    deps.log.debug({ eventKey }, "WEBHOOK_EVENTS_PROCESS disabled; skipping");
    return;
  }

  await deps.webhookEvents.recoverStaleClaims();
  const { claimed, row } = await deps.webhookEvents.tryClaimForProcessing(eventKey, leaseMs);
  if (!claimed || !row) {
    deps.log.debug({ eventKey }, "webhook event not claimable");
    return;
  }

  try {
    await dispatchWebhookRow(deps, row);
    await deps.webhookEvents.markProcessed(eventKey);
  } catch (err) {
    if (err instanceof WebhookEventDeferred) {
      // Held back, not consumed: it is processed when the source is switched on.
      await deps.webhookEvents.releaseClaim(eventKey);
      deps.log.info({ eventKey, reason: err.message }, "webhook event held back, not processed");
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    await deps.webhookEvents.markFailed(eventKey, message);
    throw err;
  }
}

export async function drainUnprocessedWebhookEvents(
  deps: ProcessInboundWebhookDeps,
  batchSize = 25,
): Promise<number> {
  if (!deps.env.WEBHOOK_EVENTS_PROCESS) return 0;

  await deps.webhookEvents.recoverStaleClaims();
  // While the quality check sync is off its notices wait in the table; they must not fill the batch.
  const excludeSources = deps.processZohoQcNotice ? [] : [ZOHO_QC_WEBHOOK_SOURCE];
  const rows = await deps.webhookEvents.listUnprocessedForDrain(batchSize, { excludeSources });
  let processed = 0;
  for (const row of rows) {
    await processInboundWebhookEvent(deps, row.eventKey);
    processed++;
  }
  return processed;
}
