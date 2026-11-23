import type { IWebhookEventRepository } from "@auction/persistence/interfaces";
import {
  type WebhookEventsQueueProducer,
  ZOHO_PRINT_PRODUCT_WEBHOOK_SOURCE,
  type ZohoPrintProductNoticeRouting,
  zohoPrintProductNoticeEventKey,
} from "@auction/queues";
import { sharedSecretMatches } from "../lib/shared-secret.js";
import { readNoticeModifiedTime } from "./zoho-notice-time.js";

export type ZohoPrintProductNoticeResponse = {
  status: 202 | 400 | 401 | 503;
  body: { error?: string } | null;
};

/** Zoho record ids are long numbers sent as text. */
const ZOHO_ID = /^\d{5,25}$/;

function parseNotice(rawBody: string, now: Date): ZohoPrintProductNoticeRouting | null {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) return null;
  const record = json as Record<string, unknown>;
  const id = typeof record.recordId === "number" ? String(record.recordId) : record.recordId;
  if (typeof id !== "string" || !ZOHO_ID.test(id.trim())) return null;
  const modifiedTime = readNoticeModifiedTime(record.modifiedTime, now);
  if (!modifiedTime.ok) return null;
  return { recordId: id.trim(), modifiedTime: modifiedTime.iso };
}

/**
 * Receives the `LAX print notice` a Zoho workflow sends when staff save a print run
 * (`Print_Products`). Its own shared secret, separate from the artworks and QC notices, so one
 * leaked secret cannot forge the others. Stored durably first and queued for the worker, which
 * reads the record from Zoho; the reply says nothing about the record, so a notice that arrives
 * twice, or late, changes nothing. The worker ignores it while `ZOHO_PRINT_CATALOGUE_MODE` is off.
 */
export class ZohoPrintProductNoticeService {
  constructor(
    private readonly secret: string | undefined,
    private readonly webhookEvents: IWebhookEventRepository,
    private readonly producer: WebhookEventsQueueProducer | null,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async handle(
    providedSecret: string | undefined,
    rawBody: string,
  ): Promise<ZohoPrintProductNoticeResponse> {
    if (!this.secret) return { status: 503, body: { error: "Zoho notices are not configured" } };
    if (!sharedSecretMatches(providedSecret, this.secret)) return { status: 401, body: null };

    const routing = parseNotice(rawBody, this.now());
    if (!routing) {
      return {
        status: 400,
        body: {
          error:
            "Expected a JSON body with a recordId and a modifiedTime that is not in the future",
        },
      };
    }

    const eventKey = zohoPrintProductNoticeEventKey(routing);
    const { claimed } = await this.webhookEvents.tryClaimEvent({
      source: ZOHO_PRINT_PRODUCT_WEBHOOK_SOURCE,
      eventKey,
      payload: { body: routing, routing },
    });
    if (claimed && this.producer) {
      try {
        await this.producer.enqueue(eventKey);
      } catch {
        // Stored; the worker's drain picks up anything not queued.
      }
    }
    return { status: 202, body: null };
  }
}
