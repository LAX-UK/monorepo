import { META_CLICK_ID_MAX_LENGTH, META_CLICK_ID_PATTERN } from "@auction/http-headers";
import { z } from "zod";

/** The cookie banner choice details the browser sent with a marketing grant. */
export type MarketingConsentMeta = {
  /** Cookie schema version. */
  version: number;
  /** When the choice was made (cookie `ts`); left out when it is implausibly far ahead of now. */
  chosenAt?: Date;
  /** Whether Marketing was offered when the choice was saved. */
  marketingOffered: boolean;
};

/** Meta browser cookies sent with a marketing grant. */
export type MarketingMetaClickIds = {
  fbp?: string;
  fbc?: string;
};

/** How far ahead of server time a cookie timestamp may be (clock skew) before it is dropped. */
export const CONSENT_TS_MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

const META_HEADER_MAX_LENGTH = 512;
const CLICK_ID = z.string().max(META_CLICK_ID_MAX_LENGTH).regex(META_CLICK_ID_PATTERN);
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

const consentMetaSchema = z
  .object({
    v: z.number().int().min(1).max(1000),
    ts: z.string().max(40).regex(ISO_TIMESTAMP),
    offered: z.boolean(),
  })
  .strict();

const clickIdsSchema = z
  .object({ fbp: CLICK_ID.optional(), fbc: CLICK_ID.optional() })
  .strict()
  .refine((ids) => ids.fbp !== undefined || ids.fbc !== undefined);

function parseJsonHeader(raw: string | undefined): unknown {
  if (raw === undefined || raw.length === 0 || raw.length > META_HEADER_MAX_LENGTH)
    return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * Strict parse; anything malformed is dropped (no logging: the values are personal data).
 * A timestamp more than {@link CONSENT_TS_MAX_FUTURE_SKEW_MS} ahead of `now` is dropped, the rest kept.
 */
export function parseConsentMetaHeader(
  raw: string | undefined,
  now: Date = new Date(),
): MarketingConsentMeta | undefined {
  const parsed = consentMetaSchema.safeParse(parseJsonHeader(raw));
  if (!parsed.success) return undefined;
  const ts = new Date(parsed.data.ts);
  if (Number.isNaN(ts.getTime())) return undefined;
  const plausible = ts.getTime() - now.getTime() <= CONSENT_TS_MAX_FUTURE_SKEW_MS;
  return {
    version: parsed.data.v,
    ...(plausible ? { chosenAt: ts } : {}),
    marketingOffered: parsed.data.offered,
  };
}

export function parseMetaClickIdsHeader(
  raw: string | undefined,
): MarketingMetaClickIds | undefined {
  const parsed = clickIdsSchema.safeParse(parseJsonHeader(raw));
  if (!parsed.success) return undefined;
  return {
    ...(parsed.data.fbp ? { fbp: parsed.data.fbp } : {}),
    ...(parsed.data.fbc ? { fbc: parsed.data.fbc } : {}),
  };
}
