import type { IWebhookEventRepository } from "@auction/persistence/interfaces";
import {
  type WebhookEventsQueueProducer,
  ZOHO_ARTWORK_WEBHOOK_SOURCE,
  type ZohoArtworkNoticeRouting,
  zohoArtworkNoticeEventKey,
} from "@auction/queues";
import type { AppLogger } from "../lib/logger.js";
import { sharedSecretMatches } from "../lib/shared-secret.js";
import { readNoticeModifiedTime } from "./zoho-notice-time.js";

export type ZohoArtworkNoticeResponse = {
  status: 202 | 400 | 401 | 503;
  body: { error?: string } | null;
};

/** Zoho record ids are long numbers sent as text. */
const ZOHO_ID = /^\d{5,25}$/;

/**
 * Whether a notice must carry `modifiedTime`. `accept_missing` is for the transition: a notice
 * without it is stored under the per-minute key, as before. `required` refuses it.
 */
export type ZohoArtworkNoticeModifiedTimeMode = "accept_missing" | "required";

/** The alert a notice without `modifiedTime` logs while `accept_missing` is on. */
export const ZOHO_ARTWORK_NOTICE_MISSING_MODIFIED_TIME_ALERT =
  "zoho_artwork_notice_missing_modified_time";

export type ZohoArtworkNoticeServiceOptions = {
  modifiedTimeMode: ZohoArtworkNoticeModifiedTimeMode;
  log?: Pick<AppLogger, "warn">;
  now?: () => Date;
};

type ParsedNotice = { routing: ZohoArtworkNoticeRouting; missingModifiedTime: boolean } | null;

function parseNotice(
  rawBody: string,
  now: Date,
  modifiedTimeMode: ZohoArtworkNoticeModifiedTimeMode,
): ParsedNotice {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (typeof json !== "object" || json === null) return null;
  const record = json as Record<string, unknown>;
  const productId =
    typeof record.productId === "number" ? String(record.productId) : record.productId;
  if (typeof productId !== "string" || !ZOHO_ID.test(productId.trim())) return null;

  // With it, two saves in the same minute are two notices. A bad or future time is always refused.
  const modifiedTime = readNoticeModifiedTime(record.modifiedTime, now);
  if (!modifiedTime.ok) {
    if (modifiedTime.problem === "missing" && modifiedTimeMode === "accept_missing") {
      return { routing: { productId: productId.trim() }, missingModifiedTime: true };
    }
    return null;
  }
  return {
    routing: { productId: productId.trim(), modifiedTime: modifiedTime.iso },
    missingModifiedTime: false,
  };
}

/**
 * Receives the notice a Zoho workflow sends when an artwork Product changes. The notice proves
 * itself with a shared secret, is stored durably before anything else, and is queued for the
 * worker, which reads the Product from Zoho. The reply is quick and says nothing about the
 * Product, so a notice that arrives twice, or late, changes nothing.
 */
export class ZohoArtworkNoticeService {
  private readonly modifiedTimeMode: ZohoArtworkNoticeModifiedTimeMode;
  private readonly log: Pick<AppLogger, "warn"> | undefined;
  private readonly now: () => Date;

  constructor(
    private readonly secret: string | undefined,
    private readonly webhookEvents: IWebhookEventRepository,
    private readonly producer: WebhookEventsQueueProducer | null,
    options: ZohoArtworkNoticeServiceOptions,
  ) {
    this.modifiedTimeMode = options.modifiedTimeMode;
    this.log = options.log;
    this.now = options.now ?? (() => new Date());
  }

  async handle(
    providedSecret: string | undefined,
    rawBody: string,
  ): Promise<ZohoArtworkNoticeResponse> {
    if (!this.secret) return { status: 503, body: { error: "Zoho notices are not configured" } };
    if (!sharedSecretMatches(providedSecret, this.secret)) return { status: 401, body: null };

    const parsed = parseNotice(rawBody, this.now(), this.modifiedTimeMode);
    if (!parsed) {
      return {
        status: 400,
        body: {
          error:
            "Expected a JSON body with a productId and a modifiedTime that is not in the future",
        },
      };
    }
    const { routing } = parsed;
    if (parsed.missingModifiedTime) {
      // Only the Product id: never the secret or the body.
      this.log?.warn(
        { alert: ZOHO_ARTWORK_NOTICE_MISSING_MODIFIED_TIME_ALERT, productId: routing.productId },
        "Zoho artwork notice has no modifiedTime; stored under the per-minute key",
      );
    }

    const eventKey = zohoArtworkNoticeEventKey(routing, this.now());
    const { claimed } = await this.webhookEvents.tryClaimEvent({
      source: ZOHO_ARTWORK_WEBHOOK_SOURCE,
      eventKey,
      payload: { body: routing, routing },
    });

    if (claimed && this.producer) {
      try {
        await this.producer.enqueue(eventKey);
      } catch {
        // The notice is stored; the worker's drain picks up anything not queued.
      }
    }
    return { status: 202, body: null };
  }
}
