import {
  MARKETING_CONSENT_META_HEADER,
  MARKETING_META_CLICK_IDS_HEADER,
} from "@auction/http-headers";
import { createMiddleware } from "hono/factory";
import {
  type MarketingConsentMeta,
  type MarketingMetaClickIds,
  parseConsentMetaHeader,
  parseMetaClickIdsHeader,
} from "../lib/marketing-consent-meta-header.js";

export type { MarketingConsentMeta, MarketingMetaClickIds };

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

export function createMarketingConsentMiddleware(options: { now?: () => Date } = {}) {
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
      const meta = parseConsentMetaHeader(
        c.req.header(MARKETING_CONSENT_HEADERS.meta),
        options.now?.() ?? new Date(),
      );
      // Click ids mean something only next to the consent details.
      if (meta) {
        c.set("marketingConsentMeta", meta);
        const clickIds = parseMetaClickIdsHeader(
          c.req.header(MARKETING_CONSENT_HEADERS.metaClickIds),
        );
        if (clickIds) c.set("marketingMetaClickIds", clickIds);
      }
    }
    await next();
  });
}
