/** Acting legal entity for multi-entity buyers (browser + server). */
export const X_LEGAL_ENTITY_ID_HEADER = "x-legal-entity-id";

/** The draft token a visitor without an account uploads enquiry files under (browser only). */
export const X_ENQUIRY_DRAFT_HEADER = "x-enquiry-draft";

/** Marketing consent forwarded from the browser cookie banner. */
export const MARKETING_CONSENT_MARKETING_HEADER = "x-lax-consent-marketing";
export const MARKETING_CONSENT_ANALYTICS_HEADER = "x-lax-consent-analytics";

/** Cookie banner choice details (`v`, `ts`, offered flag) as JSON; sent only with marketing consent. */
export const MARKETING_CONSENT_META_HEADER = "x-lax-consent-meta";

/** Meta browser cookies (`_fbp`, `_fbc`) as JSON; sent only with marketing consent. */
export const MARKETING_META_CLICK_IDS_HEADER = "x-lax-meta-click-ids";

/** Longest `_fbp` / `_fbc` value carried to the API. */
export const META_CLICK_ID_MAX_LENGTH = 256;

/**
 * Format of a Meta click id: `fb.<subdomain index>.<creation time in ms>.<random or click id>`,
 * with an optional trailing part for the suffix the Parameter Builder adds.
 */
export const META_CLICK_ID_PATTERN = /^fb\.\d\.\d{10,13}\.[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)?$/;

/** Sanitized page URL for marketing attribution (browser only). */
export const MARKETING_PAGE_URL_HEADER = "x-lax-page-url";

/** JSON snapshot of first/last campaign attribution (browser, marketing consent). */
export const MARKETING_ATTRIBUTION_HEADER = "x-lax-attribution";

/** GA4 browser client/session identifiers (browser, analytics consent). */
export const MARKETING_GA4_IDS_HEADER = "x-lax-ga4-ids";

/**
 * Custom headers the browser client may send on credentialed API calls.
 * Keep in sync with Hono CORS `allowHeaders` in apps/api.
 */
export const BROWSER_API_CUSTOM_HEADERS = [
  "Content-Type",
  "Authorization",
  "Idempotency-Key",
  MARKETING_CONSENT_MARKETING_HEADER,
  MARKETING_CONSENT_ANALYTICS_HEADER,
  MARKETING_CONSENT_META_HEADER,
  MARKETING_META_CLICK_IDS_HEADER,
  MARKETING_PAGE_URL_HEADER,
  MARKETING_ATTRIBUTION_HEADER,
  MARKETING_GA4_IDS_HEADER,
  X_LEGAL_ENTITY_ID_HEADER,
  X_ENQUIRY_DRAFT_HEADER,
] as const;
