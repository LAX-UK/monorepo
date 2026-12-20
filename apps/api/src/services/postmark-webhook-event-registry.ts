export type PostmarkWebhookPayload = Record<string, unknown> & {
  RecordType?: string;
  MessageID?: string;
  MessageId?: string;
  Type?: string;
  Email?: string;
  OriginalRecipient?: string;
  To?: string;
  /** True when Postmark has deactivated the address and stopped sending to it. */
  Inactive?: boolean;
};

export type PostmarkIngestEventType =
  | "delivered"
  | "bounce"
  | "soft_bounce"
  | "complaint"
  | "unsubscribe"
  | "open"
  | "click";

/** What a Postmark bounce Type means for us. "ignore" stores nothing and never suppresses. */
export type PostmarkBounceClass = "bounce" | "complaint" | "soft_bounce" | "ignore";

/**
 * Postmark bounce Types, with the TypeCode in a comment.
 * Source: https://postmarkapp.com/developer/api/bounce-api (Bounce types).
 * Only permanent failures block an address; temporary ones count towards the soft-bounce threshold.
 */
export const POSTMARK_BOUNCE_TYPES = {
  HardBounce: "bounce", // 1
  Transient: "soft_bounce", // 2
  Unsubscribe: "ignore", // 16
  Subscribe: "ignore", // 32
  AutoResponder: "ignore", // 64
  AddressChange: "ignore", // 128
  DnsError: "soft_bounce", // 256
  SpamNotification: "ignore", // 512
  OpenRelayTest: "ignore", // 1024
  Unknown: "soft_bounce", // 2048
  SoftBounce: "soft_bounce", // 4096
  VirusNotification: "ignore", // 8192
  ChallengeVerification: "ignore", // 16384
  BadEmailAddress: "bounce", // 100000
  SpamComplaint: "complaint", // 100001
  ManuallyDeactivated: "bounce", // 100002
  Unconfirmed: "ignore", // 100003
  Blocked: "soft_bounce", // 100006
  SMTPApiError: "ignore", // 100007
  InboundError: "ignore", // 100008
  DMARCPolicy: "ignore", // 100009
  TemplateRenderingFailed: "ignore", // 100010
} as const satisfies Record<string, PostmarkBounceClass>;

/** Classifies a Bounce payload. A Type missing from the table is treated as a soft bounce. */
export function classifyPostmarkBounce(payload: PostmarkWebhookPayload): PostmarkBounceClass {
  const type = String(payload.Type ?? "");
  const known = Object.hasOwn(POSTMARK_BOUNCE_TYPES, type)
    ? POSTMARK_BOUNCE_TYPES[type as keyof typeof POSTMARK_BOUNCE_TYPES]
    : "soft_bounce";
  // A complaint already stops mail and needs the stricter lift rule, so it outranks Inactive.
  if (known === "complaint") return known;
  // Postmark has stopped sending to the address, whatever the Type says.
  if (payload.Inactive === true) return "bounce";
  return known;
}

type PostmarkRecordTypeResolver = (
  payload: PostmarkWebhookPayload,
) => PostmarkIngestEventType | null;

const POSTMARK_RECORD_TYPE_REGISTRY: Record<
  string,
  PostmarkIngestEventType | PostmarkRecordTypeResolver
> = {
  Delivery: "delivered",
  Bounce: (payload) => {
    const cls = classifyPostmarkBounce(payload);
    return cls === "ignore" ? null : cls;
  },
  SpamComplaint: "complaint",
  SubscriptionChange: "unsubscribe",
  Open: "open",
  Click: "click",
};

/** The ingest event type for a webhook, or null when it must not be stored or acted on. */
export function mapPostmarkRecordType(
  recordType: string,
  payload: PostmarkWebhookPayload,
): PostmarkIngestEventType | null {
  const resolver = POSTMARK_RECORD_TYPE_REGISTRY[recordType];
  if (typeof resolver === "function") return resolver(payload);
  if (resolver) return resolver;
  return "delivered";
}
