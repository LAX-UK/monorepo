import {
  MARKETING_CONSENT_META_HEADER,
  MARKETING_META_CLICK_IDS_HEADER,
} from "@auction/http-headers";
import { createMiddleware } from "hono/factory";
import { z } from "zod";

/** The cookie banner choice details the browser sent with a marketing grant. */
export type MarketingConsentMeta = {
  /** Cookie schema version. */
  version: number;
  /** When the choice was made (cookie `ts`). */
  chosenAt: Date;
  /** Whether Marketing was offered when the choice was saved. */
  marketingOffered: boolean;
};

/** Meta browser cookies sent with a marketing grant. */
export type MarketingMetaClickIds = {
  fbp?: string;
  fbc?: string;
};

export type MarketingConsentVars = {
  marketingConsentMarketing?: boolean;
  marketingConsentAnalytics?: boolean;
  /** Set only when marketing is granted and the header parsed cleanly. */
  marketingConsentMeta?: MarketingConsentMeta;
  /** Set only when marketing is granted and the header parsed cleanly. */
  marketingMetaClickIds?: MarketingMetaClickIds;
};

export const MARKETING_CONSENT_HEADERS = {
  marketing: "x-lax-consent-marketing",
  analytics: "x-lax-consent-analytics",
  meta: MARKETING_CONSENT_META_HEADER,
  metaClickIds: MARKETING_META_CLICK_IDS_HEADER,
} as const;

const META_HEADER_MAX_LENGTH = 512;
const CLICK_ID_MAX_LENGTH = 256;
const CLICK_ID = z
  .string()
  .min(1)
  .max(CLICK_ID_MAX_LENGTH)
  .regex(/^[A-Za-z0-9._-]+$/);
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

/** Strict parse; anything malformed is dropped (no logging: the values are personal data). */
export function parseConsentMetaHeader(raw: string | undefined): MarketingConsentMeta | undefined {
  const parsed = consentMetaSchema.safeParse(parseJsonHeader(raw));
  if (!parsed.success) return undefined;
  const chosenAt = new Date(parsed.data.ts);
  if (Number.isNaN(chosenAt.getTime())) return undefined;
  return { version: parsed.data.v, chosenAt, marketingOffered: parsed.data.offered };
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

export function createMarketingConsentMiddleware() {
  return createMiddleware<{ Variables: MarketingConsentVars }>(async (c, next) => {
    const m = c.req.header(MARKETING_CONSENT_HEADERS.marketing);
    const a = c.req.header(MARKETING_CONSENT_HEADERS.analytics);
    if (m === "1" || m === "0") {
      c.set("marketingConsentMarketing", m === "1");
    }
    if (a === "1" || a === "0") {
      c.set("marketingConsentAnalytics", a === "1");
    }
    // The details belong to a marketing grant; without one they are never read.
    if (m === "1") {
      const meta = parseConsentMetaHeader(c.req.header(MARKETING_CONSENT_HEADERS.meta));
      if (meta) c.set("marketingConsentMeta", meta);
      const clickIds = parseMetaClickIdsHeader(
        c.req.header(MARKETING_CONSENT_HEADERS.metaClickIds),
      );
      if (clickIds) c.set("marketingMetaClickIds", clickIds);
    }
    await next();
  });
}
